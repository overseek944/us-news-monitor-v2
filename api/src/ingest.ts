import { and, desc, eq, gte, isNotNull, isNull } from "drizzle-orm";
import { db } from "./db/client.js";
import { articles, customSources, tickers, userWatchlist } from "./db/schema.js";
import { allSources } from "./sources/registry.js";
import type { NewsItem } from "./sources/base.js";

// Window over which AI dedup looks back for "same underlying story".
const DEDUP_WINDOW_MS = 48 * 60 * 60 * 1000;
// Max candidates we ask Claude to compare a new article against.
const DEDUP_CANDIDATE_LIMIT = 12;

import {
  fetchGlobalRss,
  fetchPerTickerRss,
  matchesTicker,
  parseConfig as parseRssConfig,
} from "./sources/custom-rss.js";
import { emailToNewsItem, fetchImap, type RawEmail } from "./sources/custom-imap.js";
import { fetchNitter } from "./sources/nitter.js";
import { fetchSubstackPaid } from "./sources/substack-paid.js";
import { PER_TICKER_SCORE_CAP, scoreArticle } from "./ai/analyst.js";
import { maybeFireAlerts } from "./alerts.js";
import { bus } from "./lib/event-bus.js";

interface TickerLite {
  id: number;
  symbol: string;
  name: string | null;
  cik: string | null;
}

async function fetchBuiltins(t: TickerLite): Promise<NewsItem[]> {
  const sources = allSources().filter((s) => s.enabled);
  const settled = await Promise.allSettled(
    sources.map((s) => s.fetch(t.symbol, t.name, t.cik))
  );
  const out: NewsItem[] = [];
  for (const r of settled) {
    if (r.status === "fulfilled") out.push(...r.value);
  }
  return out;
}

function scopeIncludes(scope: string, symbol: string): boolean {
  if (!scope || scope.trim().toLowerCase() === "all") return true;
  return scope
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .includes(symbol.toUpperCase());
}

async function fetchPerTickerCustom(t: TickerLite): Promise<NewsItem[]> {
  const rows = await db
    .select()
    .from(customSources)
    .where(and(eq(customSources.enabled, true), eq(customSources.kind, "rss")));

  const out: NewsItem[] = [];
  for (const cs of rows) {
    if (!scopeIncludes(cs.tickerScope, t.symbol)) continue;
    const cfg = parseRssConfig(cs.configJson);
    if (!cfg.url_template?.includes("{ticker}") && !cfg.url_template?.includes("{symbol}")) {
      continue; // global feeds handled separately
    }
    try {
      out.push(...(await fetchPerTickerRss(cs.id, cs.configJson, t.symbol)));
    } catch (e) {
      console.warn(`[custom-rss ${cs.id}] failed for ${t.symbol}:`, (e as Error).message);
    }
  }
  return out;
}

/**
 * Persist new articles for a ticker.
 *
 * Dedup strategy: ONLY per-source uniqueness here (same (ticker, source, external_id)
 * gets re-inserted as a no-op). True cross-source dedup happens later in scoreOne()
 * where Claude judges whether this article reports the same underlying event as any
 * recent scored article for the same ticker — see "duplicate_of" field on articles.
 */
async function persist(tickerId: number, items: NewsItem[]): Promise<number[]> {
  items.sort((a, b) => {
    const ta = a.publishedAt ? a.publishedAt.getTime() : 0;
    const tb = b.publishedAt ? b.publishedAt.getTime() : 0;
    return tb - ta;
  });
  const inserted: number[] = [];

  for (const it of items) {
    const existing = await db
      .select({ id: articles.id })
      .from(articles)
      .where(
        and(
          eq(articles.tickerId, tickerId),
          eq(articles.source, it.source),
          eq(articles.externalId, it.externalId)
        )
      )
      .limit(1);
    if (existing.length > 0) continue;

    const row = await db
      .insert(articles)
      .values({
        tickerId,
        source: it.source,
        externalId: it.externalId,
        title: it.title.slice(0, 2000),
        url: it.url,
        description: it.description ?? null,
        author: it.author ?? null,
        publishedAt: it.publishedAt ?? null,
      })
      .returning({ id: articles.id });
    if (row[0]) inserted.push(row[0].id);
  }
  return inserted;
}

async function scoreOne(articleId: number): Promise<void> {
  const rows = await db.select().from(articles).where(eq(articles.id, articleId)).limit(1);
  const article = rows[0];
  if (!article || article.scoredAt) return;
  const tRows = await db.select().from(tickers).where(eq(tickers.id, article.tickerId)).limit(1);
  const t = tRows[0];
  if (!t) return;

  // Build candidate list for AI dedup: recently-scored articles for the same ticker
  // that are NOT themselves duplicates, within the dedup window.
  const cutoff = new Date(Date.now() - DEDUP_WINDOW_MS);
  const candidates = await db
    .select({
      id: articles.id,
      title: articles.title,
      thesisImpact: articles.thesisImpact,
      sentiment: articles.sentiment,
    })
    .from(articles)
    .where(
      and(
        eq(articles.tickerId, t.id),
        isNotNull(articles.scoredAt),
        isNull(articles.duplicateOf),
        gte(articles.ingestedAt, cutoff)
      )
    )
    .orderBy(desc(articles.ingestedAt))
    .limit(DEDUP_CANDIDATE_LIMIT);
  // Exclude self from candidate list (in case of a re-score)
  const recentArticles = candidates
    .filter((c) => c.id !== article.id)
    .map((c) => ({
      id: c.id,
      title: c.title,
      thesisImpact: c.thesisImpact,
      sentiment: c.sentiment,
    }));

  const result = await scoreArticle({
    symbol: t.symbol,
    name: t.name,
    title: article.title,
    description: article.description,
    source: article.source,
    recentArticles,
  });
  if (!result) return;

  // Resolve duplicate_of index → article id
  let duplicateOfId: number | null = null;
  if (result.duplicateOfIndex !== null) {
    const target = recentArticles[result.duplicateOfIndex - 1];
    if (target) {
      duplicateOfId = target.id;
      console.log(
        `[dedup-ai] article=${article.id} ${t.symbol} marked duplicate of #${target.id} ("${article.title.slice(0, 60)}")`
      );
    }
  }

  await db
    .update(articles)
    .set({
      relevance: result.relevance,
      sentiment: result.sentiment,
      category: result.category,
      thesisImpact: result.thesisImpact,
      novelty: result.novelty,
      scoredAt: new Date(),
      duplicateOf: duplicateOfId,
    })
    .where(eq(articles.id, articleId));

  bus.emit("article.scored", { id: articleId });
  // Only fire alerts if not a duplicate
  if (duplicateOfId === null) {
    void maybeFireAlerts(articleId);
  }
}

export async function ingestTicker(tickerId: number): Promise<number> {
  const rows = await db.select().from(tickers).where(eq(tickers.id, tickerId)).limit(1);
  const t = rows[0];
  if (!t) return 0;
  const lite: TickerLite = { id: t.id, symbol: t.symbol, name: t.name, cik: t.cik };

  const items = await fetchBuiltins(lite);
  items.push(...(await fetchPerTickerCustom(lite)));

  const newIds = await persist(t.id, items);
  await db.update(tickers).set({ lastPolledAt: new Date() }).where(eq(tickers.id, t.id));

  if (newIds.length > 0) {
    bus.emit("articles.new", { tickerId: t.id, count: newIds.length });
    const toScore = newIds.slice(0, PER_TICKER_SCORE_CAP);
    Promise.allSettled(toScore.map(scoreOne)).catch(() => undefined);
  }
  return newIds.length;
}

async function ingestGlobalCustom(): Promise<number> {
  const allTickers = await db.select().from(tickers);
  const sRows = await db.select().from(customSources).where(eq(customSources.enabled, true));
  if (allTickers.length === 0 || sRows.length === 0) return 0;

  let total = 0;

  for (const cs of sRows) {
    // Limit candidate tickers to ones the OWNING user actually watches.
    // (Custom sources are per-user; an admin's custom RSS shouldn't seed Sarah's feed.)
    let tRows = allTickers;
    if (cs.userId) {
      const watch = await db
        .select({ tickerId: userWatchlist.tickerId })
        .from(userWatchlist)
        .where(eq(userWatchlist.userId, cs.userId));
      const owned = new Set(watch.map((w) => w.tickerId));
      tRows = allTickers.filter((t) => owned.has(t.id));
      if (tRows.length === 0) continue;
    }
    if (cs.kind === "rss") {
      const cfg = parseRssConfig(cs.configJson);
      if (!cfg.url_template || cfg.url_template.includes("{ticker}") || cfg.url_template.includes("{symbol}")) {
        continue; // per-ticker handled inside ingestTicker
      }
      let items: NewsItem[] = [];
      try {
        items = await fetchGlobalRss(cs.id, cs.configJson);
      } catch (e) {
        console.warn(`[global-rss ${cs.id}] failed:`, (e as Error).message);
      }
      total += await distributeItems(items, tRows, cs.tickerScope);
    } else if (cs.kind === "imap") {
      let msgs: RawEmail[] = [];
      try {
        msgs = await fetchImap(cs.id, cs.configJson);
      } catch (e) {
        console.warn(`[imap ${cs.id}] failed:`, (e as Error).message);
      }
      total += await distributeEmails(msgs, cs.id, tRows, cs.tickerScope);
    } else if (cs.kind === "nitter") {
      let items: NewsItem[] = [];
      try {
        items = await fetchNitter(cs.id, cs.configJson);
      } catch (e) {
        console.warn(`[nitter ${cs.id}] failed:`, (e as Error).message);
      }
      total += await distributeItems(items, tRows, cs.tickerScope);
    } else if (cs.kind === "substack_paid") {
      let items: NewsItem[] = [];
      try {
        items = await fetchSubstackPaid(cs.id, cs.configJson);
      } catch (e) {
        console.warn(`[substack_paid ${cs.id}] failed:`, (e as Error).message);
      }
      total += await distributeItems(items, tRows, cs.tickerScope);
    }
    await db
      .update(customSources)
      .set({ lastPolledAt: new Date() })
      .where(eq(customSources.id, cs.id));
  }

  return total;
}

async function distributeItems(
  items: NewsItem[],
  tickerRows: Array<{ id: number; symbol: string; name: string | null }>,
  scope: string
): Promise<number> {
  let count = 0;
  // If the user gave a non-"all" scope, the source is dedicated to those tickers —
  // route every item through without the ticker-mention filter. Only "all"-scope sources
  // run the matcher (to avoid drowning unrelated tickers in irrelevant noise).
  const scopeIsExplicit = scope.trim().toLowerCase() !== "all" && scope.trim() !== "";
  for (const t of tickerRows) {
    if (!scopeIncludes(scope, t.symbol)) continue;
    const matched = scopeIsExplicit
      ? items
      : items.filter((it) =>
          matchesTicker(`${it.title ?? ""} ${it.description ?? ""}`, t.symbol, t.name)
        );
    if (matched.length === 0) continue;
    const newIds = await persist(t.id, matched);
    count += newIds.length;
    if (newIds.length > 0) {
      bus.emit("articles.new", { tickerId: t.id, count: newIds.length });
      const toScore = newIds.slice(0, PER_TICKER_SCORE_CAP);
      Promise.allSettled(toScore.map(scoreOne)).catch(() => undefined);
    }
  }
  return count;
}

async function distributeEmails(
  msgs: RawEmail[],
  sourceId: number,
  tickerRows: Array<{ id: number; symbol: string; name: string | null }>,
  scope: string
): Promise<number> {
  let count = 0;
  const scopeIsExplicit = scope.trim().toLowerCase() !== "all" && scope.trim() !== "";
  for (const t of tickerRows) {
    if (!scopeIncludes(scope, t.symbol)) continue;
    const matched: NewsItem[] = [];
    for (const m of msgs) {
      const include =
        scopeIsExplicit || matchesTicker(`${m.subject} ${m.body}`, t.symbol, t.name);
      if (!include) continue;
      const item = emailToNewsItem(sourceId, m);
      if (item) matched.push(item);
    }
    if (matched.length === 0) continue;
    const newIds = await persist(t.id, matched);
    count += newIds.length;
    if (newIds.length > 0) {
      bus.emit("articles.new", { tickerId: t.id, count: newIds.length });
      const toScore = newIds.slice(0, PER_TICKER_SCORE_CAP);
      Promise.allSettled(toScore.map(scoreOne)).catch(() => undefined);
    }
  }
  return count;
}

/**
 * Catch-up pass: pick up unscored articles that got missed (e.g. from prior runs
 * before the dedup feature, or when persist couldn't score everything in a cycle).
 * Caps at N per ticker per cycle so Claude doesn't get hammered.
 */
const BACKLOG_PER_TICKER_PER_CYCLE = 6;

async function scoreBacklog(): Promise<number> {
  const allTickers = await db.select({ id: tickers.id }).from(tickers);
  let scored = 0;
  for (const t of allTickers) {
    const unscored = await db
      .select({ id: articles.id })
      .from(articles)
      .where(and(eq(articles.tickerId, t.id), isNull(articles.scoredAt)))
      .orderBy(desc(articles.ingestedAt))
      .limit(BACKLOG_PER_TICKER_PER_CYCLE);
    if (unscored.length === 0) continue;
    await Promise.allSettled(unscored.map((u) => scoreOne(u.id)));
    scored += unscored.length;
  }
  if (scored > 0) {
    console.log(`[backlog] scored ${scored} previously-unscored articles across ${allTickers.length} tickers`);
  }
  return scored;
}

export async function ingestAll(): Promise<{ tickers: number; newArticles: number }> {
  const rows = await db.select({ id: tickers.id }).from(tickers).orderBy(tickers.id);
  let total = 0;
  for (const { id } of rows) {
    try {
      total += await ingestTicker(id);
    } catch (e) {
      console.warn(`[ingest] ticker ${id} failed:`, (e as Error).message);
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  try {
    total += await ingestGlobalCustom();
  } catch (e) {
    console.warn(`[ingest] global custom failed:`, (e as Error).message);
  }
  try {
    await scoreBacklog();
  } catch (e) {
    console.warn(`[ingest] backlog scoring failed:`, (e as Error).message);
  }
  return { tickers: rows.length, newArticles: total };
}
