import { Hono } from "hono";
import { ingestAll } from "../ingest.js";

export const pollRoute = new Hono();

pollRoute.post("/", (c) => {
  ingestAll().catch((e) => console.warn("[poll-now] ingest failed:", e.message));
  return c.json({ queued: true });
});
