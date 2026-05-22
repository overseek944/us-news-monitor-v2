import { sqliteTable, integer, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").unique(),  // URL-friendly identifier (e.g. "sarah-chen")
  name: text("name").notNull(),
  email: text("email"),
  role: text("role").notNull().default("user"), // 'admin' | 'user'
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

export const userWatchlist = sqliteTable(
  "user_watchlist",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tickerId: integer("ticker_id")
      .notNull()
      .references(() => tickers.id, { onDelete: "cascade" }),
    addedAt: integer("added_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => ({
    userTicker: uniqueIndex("ix_user_watchlist").on(t.userId, t.tickerId),
  })
);

export const tickers = sqliteTable(
  "tickers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    symbol: text("symbol").notNull().unique(),
    name: text("name"),
    cik: text("cik"),
    addedAt: integer("added_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    lastPolledAt: integer("last_polled_at", { mode: "timestamp_ms" }),
  },
  (t) => ({
    symbolIdx: uniqueIndex("ix_ticker_symbol").on(t.symbol),
  })
);

export const articles = sqliteTable(
  "articles",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    tickerId: integer("ticker_id")
      .notNull()
      .references(() => tickers.id, { onDelete: "cascade" }),
    source: text("source").notNull(),
    externalId: text("external_id").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    canonicalUrl: text("canonical_url"), // resolved publisher URL — used for cross-source dedup
    description: text("description"),
    author: text("author"),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    ingestedAt: integer("ingested_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),

    // AI scoring (nullable; filled async)
    relevance: integer("relevance"),
    sentiment: text("sentiment"),
    category: text("category"),
    thesisImpact: text("thesis_impact"),
    novelty: integer("novelty"),
    scoredAt: integer("scored_at", { mode: "timestamp_ms" }),
    // AI-judged duplicate-of: if Claude decides this article reports the same
    // underlying event as another recently-scored article for this ticker, this
    // points to that canonical article's id. Hidden from feed/search/alerts.
    duplicateOf: integer("duplicate_of"),
  },
  (t) => ({
    dedupe: uniqueIndex("ix_article_dedupe").on(t.tickerId, t.source, t.externalId),
    tickerPub: index("ix_article_ticker_published").on(t.tickerId, t.publishedAt),
    duplicateOfIdx: index("ix_article_duplicate_of").on(t.duplicateOf),
  })
);

export const customSources = sqliteTable("custom_sources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // 'rss' | 'imap' | 'nitter' | 'substack_paid'
  configJson: text("config_json").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  tickerScope: text("ticker_scope").notNull().default("all"),
  lastPolledAt: integer("last_polled_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

export const alerts = sqliteTable("alerts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  tickerScope: text("ticker_scope").notNull().default("all"),
  minRelevance: integer("min_relevance").notNull().default(7),
  sentimentFilter: text("sentiment_filter"), // null = any, or 'bullish'/'bearish'/'neutral'
  channel: text("channel").notNull(), // 'webhook' | 'desktop' | 'log'
  channelConfig: text("channel_config").notNull().default("{}"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
});

export const alertLog = sqliteTable("alert_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  alertId: integer("alert_id")
    .notNull()
    .references(() => alerts.id, { onDelete: "cascade" }),
  articleId: integer("article_id")
    .notNull()
    .references(() => articles.id, { onDelete: "cascade" }),
  firedAt: integer("fired_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`),
  success: integer("success", { mode: "boolean" }).notNull(),
  error: text("error"),
});

export type Ticker = typeof tickers.$inferSelect;
export type NewTicker = typeof tickers.$inferInsert;
export type Article = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;
export type CustomSource = typeof customSources.$inferSelect;
export type NewCustomSource = typeof customSources.$inferInsert;
export type Alert = typeof alerts.$inferSelect;
export type NewAlert = typeof alerts.$inferInsert;
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type UserWatchlistRow = typeof userWatchlist.$inferSelect;
