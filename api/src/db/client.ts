import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../../data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const sqlite = new Database(path.join(DATA_DIR, "monitor.db"));
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

export const db = drizzle(sqlite, { schema });

/**
 * Idempotent bootstrap. For a single-user local app we don't need a full migration runner;
 * Drizzle's `drizzle-kit push` is also available via `npm run migrate`. This direct SQL
 * keeps `npm run dev` zero-config on first run.
 */
function hasColumn(table: string, column: string): boolean {
  const rows = sqlite.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return rows.some((r) => r.name === column);
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function generateUniqueSlugSync(name: string): string {
  let base = slugify(name) || "user";
  let attempt = base;
  let n = 2;
  while (true) {
    const hit = sqlite
      .prepare("SELECT id FROM users WHERE slug = ?")
      .get(attempt);
    if (!hit) return attempt;
    attempt = `${base}-${n}`;
    n++;
  }
}

export function generateUniqueSlug(name: string): string {
  return generateUniqueSlugSync(name);
}

export function ensureSchema() {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT UNIQUE,
      name TEXT NOT NULL,
      email TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS user_watchlist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      ticker_id INTEGER NOT NULL REFERENCES tickers(id) ON DELETE CASCADE,
      added_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ix_user_watchlist
      ON user_watchlist(user_id, ticker_id);

    CREATE TABLE IF NOT EXISTS tickers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      symbol TEXT NOT NULL UNIQUE,
      name TEXT,
      cik TEXT,
      added_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      last_polled_at INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ix_ticker_symbol ON tickers(symbol);

    CREATE TABLE IF NOT EXISTS articles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticker_id INTEGER NOT NULL REFERENCES tickers(id) ON DELETE CASCADE,
      source TEXT NOT NULL,
      external_id TEXT NOT NULL,
      title TEXT NOT NULL,
      url TEXT NOT NULL,
      description TEXT,
      author TEXT,
      published_at INTEGER,
      ingested_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      relevance INTEGER,
      sentiment TEXT,
      category TEXT,
      thesis_impact TEXT,
      novelty INTEGER,
      scored_at INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ix_article_dedupe
      ON articles(ticker_id, source, external_id);
    CREATE INDEX IF NOT EXISTS ix_article_ticker_published
      ON articles(ticker_id, published_at);

    CREATE TABLE IF NOT EXISTS custom_sources (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      config_json TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      ticker_scope TEXT NOT NULL DEFAULT 'all',
      last_polled_at INTEGER,
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      ticker_scope TEXT NOT NULL DEFAULT 'all',
      min_relevance INTEGER NOT NULL DEFAULT 7,
      sentiment_filter TEXT,
      channel TEXT NOT NULL,
      channel_config TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
    );

    CREATE TABLE IF NOT EXISTS alert_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      alert_id INTEGER NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
      article_id INTEGER NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      fired_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
      success INTEGER NOT NULL,
      error TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_alert_log_alert_article
      ON alert_log(alert_id, article_id);

    -- FTS5 virtual table for search across title + description + thesis_impact
    CREATE VIRTUAL TABLE IF NOT EXISTS articles_fts USING fts5(
      title, description, thesis_impact,
      content='articles', content_rowid='id', tokenize='porter unicode61'
    );

    CREATE TRIGGER IF NOT EXISTS articles_ai_fts AFTER INSERT ON articles BEGIN
      INSERT INTO articles_fts(rowid, title, description, thesis_impact)
      VALUES (new.id, new.title, new.description, new.thesis_impact);
    END;
    CREATE TRIGGER IF NOT EXISTS articles_ad_fts AFTER DELETE ON articles BEGIN
      INSERT INTO articles_fts(articles_fts, rowid, title, description, thesis_impact)
      VALUES('delete', old.id, old.title, old.description, old.thesis_impact);
    END;
    CREATE TRIGGER IF NOT EXISTS articles_au_fts AFTER UPDATE ON articles BEGIN
      INSERT INTO articles_fts(articles_fts, rowid, title, description, thesis_impact)
      VALUES('delete', old.id, old.title, old.description, old.thesis_impact);
      INSERT INTO articles_fts(rowid, title, description, thesis_impact)
      VALUES (new.id, new.title, new.description, new.thesis_impact);
    END;
  `);

  // Backfill FTS for any articles inserted before triggers existed
  sqlite.exec(`
    INSERT INTO articles_fts(rowid, title, description, thesis_impact)
    SELECT id, title, description, thesis_impact FROM articles
    WHERE id NOT IN (SELECT rowid FROM articles_fts);
  `);

  // ─── Multi-user migration ────────────────────────────────────────────────
  // 1. Add user_id columns to per-user tables if missing
  if (!hasColumn("custom_sources", "user_id")) {
    sqlite.exec(`ALTER TABLE custom_sources ADD COLUMN user_id INTEGER`);
  }
  if (!hasColumn("alerts", "user_id")) {
    sqlite.exec(`ALTER TABLE alerts ADD COLUMN user_id INTEGER`);
  }
  // Add slug column on older user rows (was added later)
  if (!hasColumn("users", "slug")) {
    sqlite.exec(`ALTER TABLE users ADD COLUMN slug TEXT`);
    // We'll backfill below once we have rows
  }
  // Cross-source dedup: canonical URL column kept for future use
  if (!hasColumn("articles", "canonical_url")) {
    sqlite.exec(`ALTER TABLE articles ADD COLUMN canonical_url TEXT`);
  }
  // AI-judged duplicate-of: filled by Claude during scoreOne when this article
  // reports the same underlying event as a recently-scored sibling.
  if (!hasColumn("articles", "duplicate_of")) {
    sqlite.exec(`ALTER TABLE articles ADD COLUMN duplicate_of INTEGER`);
  }
  sqlite.exec(
    `CREATE INDEX IF NOT EXISTS ix_article_duplicate_of ON articles(duplicate_of)`
  );

  // 2. Ensure a default admin user exists
  const userCount = (sqlite
    .prepare("SELECT COUNT(*) AS n FROM users")
    .get() as { n: number }).n;
  if (userCount === 0) {
    sqlite
      .prepare(
        "INSERT INTO users (slug, name, email, role) VALUES (?, ?, ?, 'admin')"
      )
      .run("admin", "Admin", null);
    console.log("[bootstrap] created default 'Admin' user");
  }

  // 2b. Backfill slug for any user rows missing one
  const slugless = sqlite
    .prepare("SELECT id, name FROM users WHERE slug IS NULL OR slug = ''")
    .all() as Array<{ id: number; name: string }>;
  for (const u of slugless) {
    const slug = generateUniqueSlugSync(u.name);
    sqlite.prepare("UPDATE users SET slug = ? WHERE id = ?").run(slug, u.id);
  }

  // 3. For pre-existing tickers (added before multi-user landed), assign them to
  //    the admin's watchlist so the admin doesn't see an empty feed after migration.
  const adminId = (
    sqlite.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get() as
      | { id: number }
      | undefined
  )?.id;
  if (adminId) {
    sqlite
      .prepare(
        `INSERT OR IGNORE INTO user_watchlist (user_id, ticker_id, added_at)
         SELECT ?, id, added_at FROM tickers`
      )
      .run(adminId);
    // Backfill user_id on existing custom_sources / alerts
    sqlite.prepare(`UPDATE custom_sources SET user_id = ? WHERE user_id IS NULL`).run(adminId);
    sqlite.prepare(`UPDATE alerts SET user_id = ? WHERE user_id IS NULL`).run(adminId);
  }
}
