import { Hono } from "hono";
import { z } from "zod";
import { and, eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { customSources } from "../db/schema.js";
import { bus } from "../lib/event-bus.js";
import { hasAuth } from "../sources/browser-pool.js";
import { requireUser } from "../lib/auth.js";

export const sourcesRoute = new Hono();

sourcesRoute.get("/custom", async (c) => {
  const user = await requireUser(c);
  const rows = await db
    .select()
    .from(customSources)
    .where(eq(customSources.userId, user.id))
    .orderBy(customSources.id);
  // Redact passwords from IMAP configs
  const sanitized = rows.map((cs) => {
    if (cs.kind !== "imap") return cs;
    try {
      const cfg = JSON.parse(cs.configJson);
      if (cfg.password) cfg.password = "•••";
      return { ...cs, configJson: JSON.stringify(cfg) };
    } catch {
      return cs;
    }
  });
  return c.json(sanitized);
});

const rssSchema = z.object({
  name: z.string().min(1).max(120),
  urlTemplate: z.string().url(),
  tickerScope: z.string().default("all"),
});

sourcesRoute.post("/rss", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = rssSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid rss config" }, 400);
  const { name, urlTemplate, tickerScope } = parsed.data;
  const inserted = await db
    .insert(customSources)
    .values({
      userId: user.id,
      name,
      kind: "rss",
      configJson: JSON.stringify({ url_template: urlTemplate }),
      tickerScope: tickerScope || "all",
      enabled: true,
    })
    .returning();
  bus.emit("source.added", inserted[0]);
  return c.json(inserted[0], 201);
});

const imapSchema = z.object({
  name: z.string().min(1).max(120),
  host: z.string().min(1),
  port: z.coerce.number().int().min(1).max(65535).default(993),
  username: z.string().min(1),
  password: z.string().min(1),
  folder: z.string().default("INBOX"),
  tls: z.boolean().default(true),
  tickerScope: z.string().default("all"),
});

sourcesRoute.post("/imap", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = imapSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid imap config" }, 400);
  const { name, host, port, username, password, folder, tls, tickerScope } = parsed.data;
  const inserted = await db
    .insert(customSources)
    .values({
      userId: user.id,
      name,
      kind: "imap",
      configJson: JSON.stringify({ host, port, username, password, folder, tls }),
      tickerScope: tickerScope || "all",
      enabled: true,
    })
    .returning();
  bus.emit("source.added", inserted[0]);
  // Don't return the password back
  const sanitized = { ...inserted[0]! };
  try {
    const cfg = JSON.parse(sanitized.configJson);
    cfg.password = "•••";
    sanitized.configJson = JSON.stringify(cfg);
  } catch {
    // ignore
  }
  return c.json(sanitized, 201);
});

// Twitter via Nitter
const nitterSchema = z.object({
  name: z.string().min(1).max(120),
  handle: z.string().min(1).max(64),
  instance: z.string().default("nitter.net"),
  tickerScope: z.string().default("all"),
});

sourcesRoute.post("/nitter", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = nitterSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid nitter config" }, 400);
  const { name, handle, instance, tickerScope } = parsed.data;
  const inserted = await db
    .insert(customSources)
    .values({
      userId: user.id,
      name,
      kind: "nitter",
      configJson: JSON.stringify({
        handle: handle.replace(/^@/, ""),
        instance: instance.replace(/^https?:\/\//, "").replace(/\/+$/, ""),
      }),
      tickerScope: tickerScope || "all",
      enabled: true,
    })
    .returning();
  bus.emit("source.added", inserted[0]);
  return c.json(inserted[0], 201);
});

// Substack Paid
const substackSchema = z.object({
  name: z.string().min(1).max(120),
  pubUrl: z.string().url(),
  tickerScope: z.string().default("all"),
});

sourcesRoute.post("/substack-paid", async (c) => {
  const user = await requireUser(c);
  const body = await c.req.json().catch(() => ({}));
  const parsed = substackSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid substack config" }, 400);
  const { name, pubUrl, tickerScope } = parsed.data;
  const inserted = await db
    .insert(customSources)
    .values({
      userId: user.id,
      name,
      kind: "substack_paid",
      configJson: JSON.stringify({ pubUrl }),
      tickerScope: tickerScope || "all",
      enabled: true,
    })
    .returning();
  bus.emit("source.added", inserted[0]);
  return c.json(inserted[0], 201);
});

// Auth status for browser-based sources
sourcesRoute.get("/auth-status", (c) => {
  return c.json({
    substack: hasAuth("substack"),
  });
});

sourcesRoute.post("/:id/toggle", async (c) => {
  const user = await requireUser(c);
  const id = parseInt(c.req.param("id"), 10);
  const rows = await db
    .select()
    .from(customSources)
    .where(and(eq(customSources.id, id), eq(customSources.userId, user.id)))
    .limit(1);
  const cs = rows[0];
  if (!cs) return c.json({ error: "not found" }, 404);
  await db
    .update(customSources)
    .set({ enabled: !cs.enabled })
    .where(eq(customSources.id, id));
  return c.json({ ok: true, enabled: !cs.enabled });
});

sourcesRoute.delete("/:id", async (c) => {
  const user = await requireUser(c);
  const id = parseInt(c.req.param("id"), 10);
  await db
    .delete(customSources)
    .where(and(eq(customSources.id, id), eq(customSources.userId, user.id)));
  return c.json({ ok: true });
});
