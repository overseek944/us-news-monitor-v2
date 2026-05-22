import { Hono } from "hono";
import { sql } from "drizzle-orm";
import { db } from "../db/client.js";
import { requireUser } from "../lib/auth.js";

export const searchRoute = new Hono();

interface Row {
  id: number;
  ticker_id: number;
  source: string;
  external_id: string;
  title: string;
  url: string;
  description: string | null;
  author: string | null;
  published_at: number | null;
  ingested_at: number;
  relevance: number | null;
  sentiment: string | null;
  category: string | null;
  thesis_impact: string | null;
  novelty: number | null;
  scored_at: number | null;
  t_id: number;
  t_symbol: string;
  t_name: string | null;
  t_cik: string | null;
  t_added_at: number;
  t_last_polled_at: number | null;
  rank: number;
}

function escapeFts(q: string): string {
  // Wrap each word in double quotes so FTS treats it literally, allowing things like
  // tickers and special characters. Then AND them together.
  const cleaned = q
    .replace(/["]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => `"${w}"`)
    .join(" ");
  return cleaned || `"${q.replace(/["]/g, "")}"`;
}

searchRoute.get("/", async (c) => {
  const user = await requireUser(c);
  const q = c.req.query("q")?.trim() ?? "";
  const limit = Math.min(parseInt(c.req.query("limit") ?? "50", 10), 200);
  if (!q) return c.json({ items: [], query: "" });

  const fts = escapeFts(q);
  let rows: Row[] = [];
  try {
    rows = (await db.all(sql`
      SELECT a.id, a.ticker_id, a.source, a.external_id, a.title, a.url, a.description,
             a.author, a.published_at, a.ingested_at,
             a.relevance, a.sentiment, a.category, a.thesis_impact, a.novelty, a.scored_at,
             t.id AS t_id, t.symbol AS t_symbol, t.name AS t_name, t.cik AS t_cik,
             t.added_at AS t_added_at, t.last_polled_at AS t_last_polled_at,
             articles_fts.rank AS rank
      FROM articles_fts
      JOIN articles a ON a.id = articles_fts.rowid
      JOIN tickers t ON t.id = a.ticker_id
      JOIN user_watchlist uw ON uw.ticker_id = t.id AND uw.user_id = ${user.id}
      WHERE articles_fts MATCH ${fts}
        AND a.duplicate_of IS NULL
      ORDER BY articles_fts.rank
      LIMIT ${limit}
    `)) as Row[];
  } catch (e) {
    return c.json({ error: "search failed", detail: (e as Error).message }, 400);
  }

  const items = rows.map((r) => ({
    article: {
      id: r.id,
      tickerId: r.ticker_id,
      source: r.source,
      externalId: r.external_id,
      title: r.title,
      url: r.url,
      description: r.description,
      author: r.author,
      publishedAt: r.published_at,
      ingestedAt: r.ingested_at,
      relevance: r.relevance,
      sentiment: r.sentiment,
      category: r.category,
      thesisImpact: r.thesis_impact,
      novelty: r.novelty,
      scoredAt: r.scored_at,
    },
    ticker: {
      id: r.t_id,
      symbol: r.t_symbol,
      name: r.t_name,
      cik: r.t_cik,
      addedAt: r.t_added_at,
      lastPolledAt: r.t_last_polled_at,
    },
  }));
  return c.json({ items, query: q });
});
