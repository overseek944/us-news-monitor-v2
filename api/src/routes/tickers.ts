import { Hono } from "hono";
import { z } from "zod";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { articles, tickers, userWatchlist } from "../db/schema.js";
import { getTickerMap, lookupTicker } from "../lib/ticker-lookup.js";
import { ingestTicker } from "../ingest.js";
import { bus } from "../lib/event-bus.js";
import { requireUser } from "../lib/auth.js";

export const tickersRoute = new Hono();

const ALIASES: Record<string, string[]> = {
  google: ["alphabet inc"],
  youtube: ["alphabet inc"],
  facebook: ["meta platforms"],
  whatsapp: ["meta platforms"],
  instagram: ["meta platforms"],
  fb: ["meta platforms"],
  berkshire: ["berkshire hathaway"],
  buffett: ["berkshire hathaway"],
  warren: ["berkshire hathaway"],
  brk: ["berkshire hathaway"],
  elon: ["tesla"],
  satya: ["microsoft"],
  nadella: ["microsoft"],
  bezos: ["amazon"],
  pichai: ["alphabet inc"],
  cook: ["apple inc"],
};

interface SearchHit {
  symbol: string;
  name: string;
  cik: string;
  rank: number;
}

tickersRoute.get("/search", async (c) => {
  const user = await requireUser(c);
  const q = (c.req.query("q") ?? "").trim();
  if (q.length === 0) return c.json([]);

  const map = await getTickerMap();
  const queryLc = q.toLowerCase();
  const queryUc = q.toUpperCase();
  const aliasTerms = (ALIASES[queryLc] ?? []).map((t) => t.toLowerCase());
  const allNameTerms = [queryLc, ...aliasTerms];

  function containsWordBoundary(haystack: string, needle: string): boolean {
    if (!needle) return false;
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(^|\\W)${escaped}(\\W|$)`).test(haystack);
  }

  const seen = new Set<string>();
  const hits: SearchHit[] = [];
  for (const [symbol, info] of map) {
    if (seen.has(symbol)) continue;
    const nameLc = info.name.toLowerCase();
    let rank = -1;
    if (symbol === queryUc) rank = 0;
    else if (symbol.startsWith(queryUc) && queryUc.length >= 1) rank = 1;
    else if (allNameTerms.some((t) => nameLc.startsWith(t))) rank = 2;
    else if (queryUc.length >= 2 && symbol.includes(queryUc)) rank = 3;
    else if (
      allNameTerms.some((t) => {
        if (t.length < 3) return false;
        if (t.length <= 6) return containsWordBoundary(nameLc, t);
        return nameLc.includes(t);
      })
    ) {
      rank = 4;
    }

    if (rank >= 0) {
      seen.add(symbol);
      hits.push({ symbol, name: info.name, cik: info.cik, rank });
    }
  }

  hits.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.symbol.length - b.symbol.length ||
      a.symbol.localeCompare(b.symbol)
  );

  // Mark already-in-current-user's-watchlist
  const myTickers = await db
    .select({ symbol: tickers.symbol })
    .from(userWatchlist)
    .innerJoin(tickers, eq(tickers.id, userWatchlist.tickerId))
    .where(eq(userWatchlist.userId, user.id));
  const watched = new Set(myTickers.map((r) => r.symbol));

  return c.json(
    hits.slice(0, 25).map((h) => ({
      symbol: h.symbol,
      name: h.name,
      cik: h.cik,
      alreadyAdded: watched.has(h.symbol),
    }))
  );
});

// List current user's watchlist tickers
tickersRoute.get("/", async (c) => {
  const user = await requireUser(c);
  const rows = await db
    .select({
      id: tickers.id,
      symbol: tickers.symbol,
      name: tickers.name,
      cik: tickers.cik,
      addedAt: userWatchlist.addedAt, // per-user added_at!
      lastPolledAt: tickers.lastPolledAt,
      watchlistId: userWatchlist.id,
    })
    .from(userWatchlist)
    .innerJoin(tickers, eq(tickers.id, userWatchlist.tickerId))
    .where(eq(userWatchlist.userId, user.id))
    .orderBy(tickers.symbol);

  const result = [];
  for (const t of rows) {
    const cnt = await db
      .select({ n: count() })
      .from(articles)
      .where(eq(articles.tickerId, t.id));
    result.push({ ...t, articleCount: cnt[0]?.n ?? 0 });
  }
  return c.json(result);
});

const addSchema = z.object({ symbol: z.string().min(1).max(16) });

async function ensureTicker(symbol: string) {
  const existing = await db.select().from(tickers).where(eq(tickers.symbol, symbol)).limit(1);
  if (existing[0]) return existing[0];
  const info = await lookupTicker(symbol);
  if (!info) return null;
  const inserted = await db
    .insert(tickers)
    .values({ symbol, name: info.name, cik: info.cik })
    .returning();
  return inserted[0]!;
}

tickersRoute.post("/", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = addSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid symbol" }, 400);
  const symbol = parsed.data.symbol.trim().toUpperCase();

  const ticker = await ensureTicker(symbol);
  if (!ticker) return c.json({ error: `${symbol} not found in SEC registry` }, 404);

  // Add to this user's watchlist (idempotent)
  await db
    .insert(userWatchlist)
    .values({ userId: user.id, tickerId: ticker.id })
    .onConflictDoNothing({ target: [userWatchlist.userId, userWatchlist.tickerId] });

  bus.emit("ticker.added", { userId: user.id, tickerId: ticker.id, symbol: ticker.symbol });

  // If this is the first user to watch this ticker, kick off ingestion
  const totalWatching = (await db
    .select({ n: count() })
    .from(userWatchlist)
    .where(eq(userWatchlist.tickerId, ticker.id)))[0]?.n ?? 0;
  if (totalWatching === 1) {
    ingestTicker(ticker.id).catch((e) => console.warn("first-ingest failed:", e.message));
  }

  return c.json({ ...ticker, addedToWatchlist: true }, 201);
});

// Bulk add — used for starter packs
const bulkSchema = z.object({ symbols: z.array(z.string().min(1).max(16)).min(1).max(50) });

tickersRoute.post("/bulk", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid symbols list" }, 400);

  const added: string[] = [];
  const skipped: string[] = [];
  const newIngest: number[] = [];

  for (const raw of parsed.data.symbols) {
    const symbol = raw.trim().toUpperCase();
    const ticker = await ensureTicker(symbol);
    if (!ticker) {
      skipped.push(symbol);
      continue;
    }
    await db
      .insert(userWatchlist)
      .values({ userId: user.id, tickerId: ticker.id })
      .onConflictDoNothing({ target: [userWatchlist.userId, userWatchlist.tickerId] });
    added.push(symbol);
    const totalWatching = (await db
      .select({ n: count() })
      .from(userWatchlist)
      .where(eq(userWatchlist.tickerId, ticker.id)))[0]?.n ?? 0;
    if (totalWatching === 1) newIngest.push(ticker.id);
  }

  // Fire off any new ingestions concurrently
  for (const tid of newIngest) {
    ingestTicker(tid).catch((e) => console.warn("first-ingest failed:", e.message));
  }
  bus.emit("ticker.added", { userId: user.id, bulk: added });
  return c.json({ added, skipped });
});

tickersRoute.delete("/:id", async (c) => {
  const user = await requireUser(c);
  const tickerId = parseInt(c.req.param("id"), 10);
  if (Number.isNaN(tickerId)) return c.json({ error: "bad id" }, 400);
  // Remove from this user's watchlist only; the ticker stays in DB for other users.
  await db
    .delete(userWatchlist)
    .where(and(eq(userWatchlist.userId, user.id), eq(userWatchlist.tickerId, tickerId)));
  bus.emit("ticker.removed", { userId: user.id, tickerId });
  return c.json({ ok: true });
});

// silence unused inArray/sql for future use
void inArray;
void sql;
