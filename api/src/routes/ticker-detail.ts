import { Hono } from "hono";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { articles, tickers, userWatchlist } from "../db/schema.js";
import { requireUser } from "../lib/auth.js";

export const tickerDetailRoute = new Hono();

tickerDetailRoute.get("/:symbol", async (c) => {
  const user = await requireUser(c);
  const sym = c.req.param("symbol").toUpperCase();
  const tRows = await db.select().from(tickers).where(eq(tickers.symbol, sym)).limit(1);
  const t = tRows[0];
  if (!t) return c.json({ error: "ticker not found" }, 404);
  // is the ticker on this user's watchlist? frontend uses this to show "Add to watchlist"
  const watch = await db
    .select()
    .from(userWatchlist)
    .where(and(eq(userWatchlist.userId, user.id), eq(userWatchlist.tickerId, t.id)))
    .limit(1);
  const onWatchlist = watch.length > 0;

  // Daily sentiment counts over last 30 days
  const sinceMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const trend = (await db.all(sql`
    SELECT
      strftime('%Y-%m-%d', COALESCE(${articles.publishedAt}, ${articles.ingestedAt}) / 1000, 'unixepoch') AS day,
      SUM(CASE WHEN ${articles.sentiment} = 'bullish' THEN 1 ELSE 0 END) AS bullish,
      SUM(CASE WHEN ${articles.sentiment} = 'bearish' THEN 1 ELSE 0 END) AS bearish,
      SUM(CASE WHEN ${articles.sentiment} = 'neutral' THEN 1 ELSE 0 END) AS neutral,
      COUNT(*) AS total
    FROM ${articles}
    WHERE ${articles.tickerId} = ${t.id}
      AND COALESCE(${articles.publishedAt}, ${articles.ingestedAt}) >= ${sinceMs}
    GROUP BY day
    ORDER BY day
  `)) as Array<{ day: string; bullish: number; bearish: number; neutral: number; total: number }>;

  // Source breakdown
  const sourceBreakdown = await db
    .select({ source: articles.source, n: count() })
    .from(articles)
    .where(eq(articles.tickerId, t.id))
    .groupBy(articles.source);

  // Category breakdown (only scored)
  const categoryBreakdown = await db
    .select({ category: articles.category, n: count() })
    .from(articles)
    .where(and(eq(articles.tickerId, t.id), sql`${articles.category} IS NOT NULL`))
    .groupBy(articles.category);

  // High-relevance recent stories (timeline)
  const timeline = await db
    .select()
    .from(articles)
    .where(
      and(
        eq(articles.tickerId, t.id),
        gte(articles.relevance, 6),
        sql`COALESCE(${articles.publishedAt}, ${articles.ingestedAt}) >= ${sinceMs}`
      )
    )
    .orderBy(desc(sql`COALESCE(${articles.publishedAt}, ${articles.ingestedAt})`))
    .limit(30);

  // Top-relevance items overall
  const top = await db
    .select()
    .from(articles)
    .where(eq(articles.tickerId, t.id))
    .orderBy(desc(articles.relevance), desc(articles.ingestedAt))
    .limit(10);

  return c.json({
    ticker: { ...t, addedAt: watch[0]?.addedAt ?? t.addedAt, onWatchlist },
    trend,
    sourceBreakdown,
    categoryBreakdown,
    timeline,
    top,
  });
});
