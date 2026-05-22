import dns from "node:dns";
// Force IPv4-first DNS resolution. Many free data hosts (openinsider, some reddit
// edge nodes) have IPv6 records that route to dead/unreachable addresses; Happy-Eyeballs
// in Node 22 takes too long to fall back, surfacing as ETIMEDOUT/fetch-failed.
dns.setDefaultResultOrder("ipv4first");

import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";
import { ensureSchema } from "./db/client.js";
import { startScheduler } from "./scheduler.js";
import { tickersRoute } from "./routes/tickers.js";
import { feedRoute } from "./routes/feed.js";
import { statsRoute } from "./routes/stats.js";
import { eventsRoute } from "./routes/events.js";
import { pollRoute } from "./routes/poll.js";
import { sourcesRoute } from "./routes/sources.js";
import { alertsRoute } from "./routes/alerts.js";
import { searchRoute } from "./routes/search.js";
import { tickerDetailRoute } from "./routes/ticker-detail.js";
import { usersRoute } from "./routes/users.js";
import { SOURCE_DESCRIPTIONS, SOURCE_LABELS, allSources } from "./sources/registry.js";

const PORT = parseInt(process.env.PORT ?? "3001", 10);

ensureSchema();

const app = new Hono();

app.use("*", logger());
app.use(
  "/api/*",
  cors({
    origin: ["http://localhost:5173", "http://127.0.0.1:5173"],
    credentials: true,
    allowHeaders: ["Content-Type", "X-User-Id"],
    exposeHeaders: ["X-User-Id"],
  })
);

app.get("/api/health", (c) => c.json({ ok: true }));
app.get("/api/sources/builtin", async (c) => {
  const { db } = await import("./db/client.js");
  const { sql } = await import("drizzle-orm");
  const counts = (await db.all(
    sql`SELECT source, COUNT(*) AS n FROM articles GROUP BY source`
  )) as Array<{ source: string; n: number }>;
  const countMap = new Map(counts.map((c) => [c.source, c.n]));
  return c.json(
    allSources().map((s) => ({
      name: s.name,
      label: SOURCE_LABELS[s.name] ?? s.name,
      description: SOURCE_DESCRIPTIONS[s.name] ?? "",
      enabled: s.enabled,
      count: countMap.get(s.name) ?? 0,
    }))
  );
});
app.get("/api/sources/labels", async (c) => {
  const { db } = await import("./db/client.js");
  const { customSources } = await import("./db/schema.js");
  const { eq } = await import("drizzle-orm");
  const { requireUser } = await import("./lib/auth.js");
  const user = await requireUser(c);
  const rows = await db.select().from(customSources).where(eq(customSources.userId, user.id));
  const labels: Record<string, string> = { ...SOURCE_LABELS };
  for (const cs of rows) {
    labels[`custom_${cs.kind}_${cs.id}`] = `✦ ${cs.name}`;
  }
  return c.json(labels);
});

app.route("/api/users", usersRoute);
app.route("/api/tickers", tickersRoute);
app.route("/api/ticker", tickerDetailRoute); // /api/ticker/:symbol returns detail
app.route("/api/feed", feedRoute);
app.route("/api/stats", statsRoute);
app.route("/api/events", eventsRoute);
app.route("/api/poll", pollRoute);
app.route("/api/sources", sourcesRoute);
app.route("/api/alerts", alertsRoute);
app.route("/api/search", searchRoute);

startScheduler();

serve({ fetch: app.fetch, port: PORT }, (info) => {
  console.log(`[api] http://127.0.0.1:${info.port}`);
});
