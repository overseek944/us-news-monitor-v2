/**
 * Twitter via Nitter — public Nitter instance exposes per-handle RSS without auth.
 *
 * Config: { handle: "elonmusk", instance: "nitter.net" }
 *
 * Public Nitter instances often interact badly with Node's undici fetch (200 with
 * empty body). We bypass undici and use raw https.get which behaves like curl.
 *
 * Reality check: most public Nitter instances are flaky in 2026 — users may need
 * to point at a self-hosted instance or swap instance after failures.
 */
import Parser from "rss-parser";
import https from "node:https";
import type { NewsItem } from "./base.js";

const parser = new Parser();

function rawHttpsGet(url: string, redirects = 3): Promise<string> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.get(
      {
        host: u.hostname,
        path: u.pathname + u.search,
        family: 4,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
          Accept: "application/rss+xml, application/xml;q=0.9, */*;q=0.8",
          "Accept-Encoding": "identity",
        },
        timeout: 12_000,
      },
      (res) => {
        if (
          res.statusCode &&
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location &&
          redirects > 0
        ) {
          rawHttpsGet(new URL(res.headers.location, url).toString(), redirects - 1).then(
            resolve,
            reject
          );
          return;
        }
        if (res.statusCode !== 200) {
          reject(new Error(`status ${res.statusCode}`));
          return;
        }
        let body = "";
        res.setEncoding("utf-8");
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve(body));
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

interface NitterConfig {
  handle?: string;
  instance?: string;
}

function parseConfig(json: string): NitterConfig {
  try {
    return JSON.parse(json || "{}");
  } catch {
    return {};
  }
}

export async function fetchNitter(sourceId: number, configJson: string): Promise<NewsItem[]> {
  const cfg = parseConfig(configJson);
  const handle = (cfg.handle ?? "").replace(/^@/, "").trim();
  const instance = (cfg.instance ?? "nitter.net").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!handle) return [];

  const url = `https://${instance}/${encodeURIComponent(handle)}/rss`;
  let xml = "";
  try {
    xml = await rawHttpsGet(url);
  } catch (err) {
    console.warn(
      `[nitter ${sourceId}] fetch failed @${handle} via ${instance}:`,
      (err as Error).message
    );
    return [];
  }
  if (!xml || xml.length < 200) {
    console.warn(`[nitter ${sourceId}] empty body from ${instance} for @${handle}`);
    return [];
  }

  try {
    const feed = await parser.parseString(xml);
    const out: NewsItem[] = [];
    for (const e of feed.items) {
      const title = (e.title ?? "").trim();
      const link = e.link ?? "";
      if (!title || !link) continue;
      const externalId = String(e.guid ?? e.id ?? link);
      let publishedAt: Date | null = null;
      const ds = e.isoDate ?? e.pubDate;
      if (ds) {
        const d = new Date(ds);
        if (!Number.isNaN(d.getTime())) publishedAt = d;
      }
      out.push({
        source: `custom_nitter_${sourceId}`,
        externalId,
        title: `@${handle}: ${title}`,
        url: link,
        description: (e.contentSnippet ?? e.content ?? "").trim().slice(0, 1000) || null,
        author: `@${handle}`,
        publishedAt,
      });
    }
    console.log(`[nitter ${sourceId}] @${handle}: ${out.length} items`);
    return out;
  } catch (err) {
    console.warn(`[nitter ${sourceId}] parse failed:`, (err as Error).message);
    return [];
  }
}
