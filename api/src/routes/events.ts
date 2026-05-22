import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { bus } from "../lib/event-bus.js";

export const eventsRoute = new Hono();

/**
 * Server-Sent Events stream. Browser connects once with EventSource('/api/events')
 * and receives `article.scored`, `articles.new`, `ticker.added` events.
 */
eventsRoute.get("/", (c) => {
  return streamSSE(c, async (stream) => {
    let i = 0;
    const unsubscribe = bus.subscribe(async (event) => {
      await stream.writeSSE({
        id: String(i++),
        event: event.type,
        data: JSON.stringify(event.data),
      });
    });

    // Heartbeat every 25s to keep proxies happy
    const heartbeat = setInterval(() => {
      stream.writeSSE({ event: "ping", data: "1" }).catch(() => undefined);
    }, 25000);

    await stream.writeSSE({ event: "connected", data: "1" });

    // Wait until client disconnects
    return new Promise<void>((resolve) => {
      stream.onAbort(() => {
        clearInterval(heartbeat);
        unsubscribe();
        resolve();
      });
    });
  });
});
