import { Hono } from "hono";
import { and, count, eq, isNotNull, sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { articles, tickers, userWatchlist } from "../db/schema.js";
import { isAiEnabled } from "../ai/analyst.js";
import { requireUser } from "../lib/auth.js";

export const statsRoute = new Hono();

statsRoute.get("/", async (c) => {
  const user = await requireUser(c);
  const tickerCount = (
    await db
      .select({ n: count() })
      .from(userWatchlist)
      .where(eq(userWatchlist.userId, user.id))
  )[0]?.n ?? 0;
  const articleCount = (
    await db.all(sql`
      SELECT COUNT(*) AS n
      FROM ${articles} a
      JOIN ${userWatchlist} uw ON uw.ticker_id = a.ticker_id
      WHERE uw.user_id = ${user.id}
    `) as Array<{ n: number }>
  )[0]?.n ?? 0;
  const scoredCount = (
    await db.all(sql`
      SELECT COUNT(*) AS n
      FROM ${articles} a
      JOIN ${userWatchlist} uw ON uw.ticker_id = a.ticker_id
      WHERE uw.user_id = ${user.id} AND a.scored_at IS NOT NULL
    `) as Array<{ n: number }>
  )[0]?.n ?? 0;

  return c.json({
    tickers: tickerCount,
    articles: articleCount,
    scored: scoredCount,
    aiEnabled: await isAiEnabled(),
    pollInterval: parseInt(process.env.POLL_INTERVAL_SECONDS ?? "300", 10),
  });
});

// silence unused for tree-shaking parity
void and;
void tickers;
void isNotNull;
