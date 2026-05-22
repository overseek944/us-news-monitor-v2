import { Hono } from "hono";
import { and, asc, desc, eq, gte, inArray, isNull, sql, type SQL } from "drizzle-orm";
import { db } from "../db/client.js";
import { articles, tickers, userWatchlist } from "../db/schema.js";
import { requireUser } from "../lib/auth.js";

export const feedRoute = new Hono();

function splitCsv(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

feedRoute.get("/", async (c) => {
  const user = await requireUser(c);
  const ticker = c.req.query("ticker");
  const tickerList = [
    ...(ticker ? [ticker.toUpperCase()] : []),
    ...splitCsv(c.req.query("tickers")).map((t) => t.toUpperCase()),
  ];
  const sources = [
    ...(c.req.query("source") ? [c.req.query("source")!] : []),
    ...splitCsv(c.req.query("sources")),
  ];
  const categories = [
    ...(c.req.query("category") ? [c.req.query("category")!] : []),
    ...splitCsv(c.req.query("categories")),
  ];
  const minRelevance = parseInt(c.req.query("min_relevance") ?? "0", 10);
  const sentiment = c.req.query("sentiment");
  const sinceMs = parseInt(c.req.query("since_ms") ?? "0", 10);
  const limit = Math.min(parseInt(c.req.query("limit") ?? "150", 10), 500);
  const includeBackfill = c.req.query("include_backfill") === "1";
  const sort = c.req.query("sort") ?? "newest";

  // Always restrict to tickers the current user has on their watchlist.
  // Also hide AI-flagged duplicates by default (set ?include_duplicates=1 to show them).
  const includeDuplicates = c.req.query("include_duplicates") === "1";
  const filters: SQL[] = [eq(userWatchlist.userId, user.id)];
  if (!includeDuplicates) {
    filters.push(isNull(articles.duplicateOf));
  }

  if (tickerList.length === 1) filters.push(eq(tickers.symbol, tickerList[0]!));
  else if (tickerList.length > 1) filters.push(inArray(tickers.symbol, tickerList));

  if (sources.length === 1) filters.push(eq(articles.source, sources[0]!));
  else if (sources.length > 1) filters.push(inArray(articles.source, sources));

  if (categories.length === 1) filters.push(eq(articles.category, categories[0]!));
  else if (categories.length > 1) filters.push(inArray(articles.category, categories));

  if (minRelevance > 0) filters.push(gte(articles.relevance, minRelevance));
  if (sentiment && ["bullish", "bearish", "neutral"].includes(sentiment)) {
    filters.push(eq(articles.sentiment, sentiment));
  }
  if (sinceMs > 0) {
    filters.push(sql`COALESCE(${articles.publishedAt}, ${articles.ingestedAt}) >= ${sinceMs}`);
  }
  if (!includeBackfill) {
    // Purist mode uses each USER'S added_at — the moment they started watching this ticker.
    filters.push(
      sql`COALESCE(${articles.publishedAt}, ${articles.ingestedAt}) > ${userWatchlist.addedAt}`
    );
  }

  const publishedExpr = sql`COALESCE(${articles.publishedAt}, ${articles.ingestedAt})`;
  let orderBy: SQL | ReturnType<typeof desc>;
  switch (sort) {
    case "relevance":
      orderBy = desc(sql`COALESCE(${articles.relevance}, 0)`);
      break;
    case "novelty":
      orderBy = desc(sql`COALESCE(${articles.novelty}, 0)`);
      break;
    case "oldest":
      orderBy = asc(publishedExpr);
      break;
    case "newest":
    default:
      orderBy = desc(publishedExpr);
      break;
  }

  const rows = await db
    .select({ article: articles, ticker: tickers })
    .from(articles)
    .innerJoin(tickers, eq(tickers.id, articles.tickerId))
    .innerJoin(userWatchlist, eq(userWatchlist.tickerId, tickers.id))
    .where(and(...filters))
    .orderBy(orderBy)
    .limit(limit);

  return c.json({ items: rows, includeBackfill, sort });
});

feedRoute.get("/categories", async (c) => {
  const user = await requireUser(c);
  const rows = (await db.all(sql`
    SELECT a.category AS category, COUNT(*) AS n
    FROM ${articles} a
    JOIN ${userWatchlist} uw ON uw.ticker_id = a.ticker_id
    WHERE a.category IS NOT NULL AND uw.user_id = ${user.id} AND a.duplicate_of IS NULL
    GROUP BY a.category
    ORDER BY n DESC
  `)) as Array<{ category: string; n: number }>;
  return c.json(rows);
});
