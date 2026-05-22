import Parser from "rss-parser";
import type { NewsItem } from "./base.js";

const parser = new Parser({
  headers: { "User-Agent": "Mozilla/5.0 (US News Monitor)" },
});

interface RssConfig {
  url_template?: string;
}

export function parseConfig(json: string): RssConfig {
  try {
    return JSON.parse(json || "{}");
  } catch {
    return {};
  }
}

async function fetchFeed(url: string): Promise<NewsItem[]> {
  try {
    const feed = await parser.parseURL(url);
    return feed.items
      .map((e): NewsItem | null => {
        const title = (e.title ?? "").trim();
        const link = e.link ?? "";
        if (!title || !link) return null;
        let publishedAt: Date | null = null;
        const ds = e.isoDate ?? e.pubDate;
        if (ds) {
          const d = new Date(ds);
          if (!Number.isNaN(d.getTime())) publishedAt = d;
        }
        return {
          source: "custom_rss",
          externalId: String(e.guid ?? e.id ?? link),
          title,
          url: link,
          description: e.contentSnippet ?? e.content ?? null,
          author: e.creator ?? e.author ?? null,
          publishedAt,
        };
      })
      .filter((x): x is NewsItem => x !== null);
  } catch (err) {
    console.warn(`[custom_rss] fetch failed ${url}:`, (err as Error).message);
    return [];
  }
}

export async function fetchPerTickerRss(
  sourceId: number,
  configJson: string,
  symbol: string
): Promise<NewsItem[]> {
  const cfg = parseConfig(configJson);
  const tmpl = (cfg.url_template ?? "").trim();
  if (!tmpl.includes("{ticker}") && !tmpl.includes("{symbol}")) return [];
  const url = tmpl.replace(/\{ticker\}/g, symbol).replace(/\{symbol\}/g, symbol);
  const items = await fetchFeed(url);
  return items.map((it) => ({ ...it, source: `custom_rss_${sourceId}` }));
}

export async function fetchGlobalRss(sourceId: number, configJson: string): Promise<NewsItem[]> {
  const cfg = parseConfig(configJson);
  const tmpl = (cfg.url_template ?? "").trim();
  if (!tmpl || tmpl.includes("{ticker}") || tmpl.includes("{symbol}")) return [];
  const items = await fetchFeed(tmpl);
  return items.map((it) => ({ ...it, source: `custom_rss_${sourceId}` }));
}

/** Word-boundary match for $TICKER / TICKER / company name. */
export function matchesTicker(
  text: string,
  symbol: string,
  companyName: string | null
): boolean {
  if (!text) return false;
  const safe = symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (new RegExp(`(?<![A-Z])${safe}(?![A-Z])`).test(text)) return true;
  if (new RegExp(`\\$${safe}\\b`, "i").test(text)) return true;
  if (companyName) {
    const cn = companyName
      .replace(", Inc.", "")
      .replace(" Inc.", "")
      .replace(" Corp", "")
      .trim();
    if (cn.length >= 4 && new RegExp(cn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i").test(text)) {
      return true;
    }
  }
  return false;
}
