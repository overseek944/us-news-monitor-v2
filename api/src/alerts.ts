import { and, eq } from "drizzle-orm";
import { db } from "./db/client.js";
import { alertLog, alerts, articles, tickers } from "./db/schema.js";
import type { Alert, Article, Ticker } from "./db/schema.js";
import { bus } from "./lib/event-bus.js";

function scopeIncludes(scope: string, symbol: string): boolean {
  if (!scope || scope.trim().toLowerCase() === "all") return true;
  return scope
    .split(",")
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .includes(symbol.toUpperCase());
}

async function dispatch(alert: Alert, article: Article, ticker: Ticker): Promise<void> {
  if (alert.channel === "log") {
    console.log(
      `[alert ${alert.name}] ${ticker.symbol} · rel=${article.relevance} · ${article.title}`
    );
    return;
  }
  if (alert.channel === "desktop") {
    bus.emit("alert.fired", {
      alert: { id: alert.id, name: alert.name },
      article,
      ticker,
    });
    return;
  }
  if (alert.channel === "webhook") {
    let config: { url?: string; headers?: Record<string, string> } = {};
    try {
      config = JSON.parse(alert.channelConfig);
    } catch {
      throw new Error("invalid webhook config");
    }
    if (!config.url) throw new Error("webhook url missing");
    const r = await fetch(config.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(config.headers ?? {}) },
      body: JSON.stringify({
        alert: { id: alert.id, name: alert.name },
        article,
        ticker,
      }),
    });
    if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
    return;
  }
  throw new Error(`unknown channel: ${alert.channel}`);
}

export async function maybeFireAlerts(articleId: number): Promise<void> {
  const rows = await db
    .select({ article: articles, ticker: tickers })
    .from(articles)
    .innerJoin(tickers, eq(tickers.id, articles.tickerId))
    .where(eq(articles.id, articleId))
    .limit(1);
  const row = rows[0];
  if (!row) return;
  const { article, ticker } = row;
  if (article.relevance === null) return;
  // Don't fire alerts on AI-flagged duplicates — the canonical article already fired.
  if (article.duplicateOf !== null) return;

  const activeAlerts = await db.select().from(alerts).where(eq(alerts.enabled, true));
  for (const alert of activeAlerts) {
    if (!scopeIncludes(alert.tickerScope, ticker.symbol)) continue;
    if ((article.relevance ?? 0) < alert.minRelevance) continue;
    if (alert.sentimentFilter && article.sentiment !== alert.sentimentFilter) continue;

    const already = await db
      .select({ id: alertLog.id })
      .from(alertLog)
      .where(and(eq(alertLog.alertId, alert.id), eq(alertLog.articleId, article.id)))
      .limit(1);
    if (already.length > 0) continue;

    try {
      await dispatch(alert, article, ticker);
      await db.insert(alertLog).values({
        alertId: alert.id,
        articleId: article.id,
        success: true,
      });
    } catch (e) {
      await db.insert(alertLog).values({
        alertId: alert.id,
        articleId: article.id,
        success: false,
        error: (e as Error).message.slice(0, 500),
      });
    }
  }
}
