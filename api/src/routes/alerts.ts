import { Hono } from "hono";
import { z } from "zod";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "../db/client.js";
import { alertLog, alerts, articles, tickers } from "../db/schema.js";
import { requireUser } from "../lib/auth.js";

export const alertsRoute = new Hono();

alertsRoute.get("/", async (c) => {
  const user = await requireUser(c);
  const rows = await db.select().from(alerts).where(eq(alerts.userId, user.id)).orderBy(alerts.id);
  return c.json(rows);
});

/**
 * Inbox endpoint — all alert fires across the user's alerts, newest first.
 * Joined with article + ticker + alert metadata so the UI can render full cards.
 */
alertsRoute.get("/log", async (c) => {
  const user = await requireUser(c);
  const limit = Math.min(parseInt(c.req.query("limit") ?? "100", 10), 500);
  const rows = await db
    .select({
      log: alertLog,
      alert: alerts,
      article: articles,
      ticker: tickers,
    })
    .from(alertLog)
    .innerJoin(alerts, eq(alerts.id, alertLog.alertId))
    .innerJoin(articles, eq(articles.id, alertLog.articleId))
    .innerJoin(tickers, eq(tickers.id, articles.tickerId))
    .where(and(eq(alerts.userId, user.id), isNull(articles.duplicateOf)))
    .orderBy(desc(alertLog.firedAt))
    .limit(limit);
  return c.json({ items: rows });
});

const alertSchema = z.object({
  name: z.string().min(1).max(120),
  tickerScope: z.string().default("all"),
  minRelevance: z.coerce.number().int().min(0).max(10).default(7),
  sentimentFilter: z.enum(["bullish", "bearish", "neutral"]).nullable().optional(),
  channel: z.enum(["log", "desktop", "webhook"]),
  webhookUrl: z.string().url().optional(),
  webhookHeaders: z.record(z.string(), z.string()).optional(),
});

alertsRoute.post("/", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = alertSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.flatten() }, 400);
  const d = parsed.data;

  let channelConfig = "{}";
  if (d.channel === "webhook") {
    if (!d.webhookUrl) return c.json({ error: "webhookUrl required" }, 400);
    channelConfig = JSON.stringify({ url: d.webhookUrl, headers: d.webhookHeaders ?? {} });
  }

  const inserted = await db
    .insert(alerts)
    .values({
      userId: user.id,
      name: d.name,
      tickerScope: d.tickerScope || "all",
      minRelevance: d.minRelevance,
      sentimentFilter: d.sentimentFilter ?? null,
      channel: d.channel,
      channelConfig,
      enabled: true,
    })
    .returning();
  return c.json(inserted[0], 201);
});

alertsRoute.post("/:id/toggle", async (c) => {
  const user = await requireUser(c);
  const id = parseInt(c.req.param("id"), 10);
  const rows = await db
    .select()
    .from(alerts)
    .where(and(eq(alerts.id, id), eq(alerts.userId, user.id)))
    .limit(1);
  const row = rows[0];
  if (!row) return c.json({ error: "not found" }, 404);
  await db.update(alerts).set({ enabled: !row.enabled }).where(eq(alerts.id, id));
  return c.json({ ok: true, enabled: !row.enabled });
});

alertsRoute.delete("/:id", async (c) => {
  const user = await requireUser(c);
  const id = parseInt(c.req.param("id"), 10);
  await db
    .delete(alerts)
    .where(and(eq(alerts.id, id), eq(alerts.userId, user.id)));
  return c.json({ ok: true });
});

alertsRoute.get("/:id/log", async (c) => {
  const id = parseInt(c.req.param("id"), 10);
  const rows = await db
    .select()
    .from(alertLog)
    .where(eq(alertLog.alertId, id))
    .orderBy(desc(alertLog.firedAt))
    .limit(50);
  return c.json(rows);
});
