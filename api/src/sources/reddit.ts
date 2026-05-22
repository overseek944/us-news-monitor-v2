import Parser from "rss-parser";
import type { NewsItem, Source } from "./base.js";

const SUBREDDITS =
  process.env.REDDIT_SUBREDDITS ?? "stocks,investing,wallstreetbets,SecurityAnalysis,ValueInvesting";

// Reddit's RSS endpoints 403 most non-browser User-Agents. We bypass rss-parser's HTTP
// layer (which doesn't reliably set custom UA in older versions) and fetch the XML
// ourselves, then hand it to parseString.
const parser = new Parser();

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

export class RedditSource implements Source {
  readonly name = "reddit";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    const subs = SUBREDDITS.split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .join("+");
    if (!subs) return [];

    const terms = [`"$${symbol}"`, `"${symbol}"`];
    if (companyName) {
      const cn = companyName
        .replace(", Inc.", "")
        .replace(" Inc.", "")
        .replace(" Corp", "")
        .trim();
      if (cn.length >= 4) terms.push(`"${cn}"`);
    }
    const q = encodeURIComponent(terms.join(" OR "));
    const url = `https://www.reddit.com/r/${subs}/search.rss?q=${q}&restrict_sr=on&sort=new&t=week`;

    let xml: string;
    try {
      const r = await fetch(url, {
        headers: {
          "User-Agent": BROWSER_UA,
          Accept: "application/atom+xml, application/rss+xml, application/xml;q=0.9, */*;q=0.8",
          "Accept-Language": "en-US,en;q=0.9",
        },
      });
      if (!r.ok) {
        console.warn(`[reddit] fetch failed for ${symbol}: Status code ${r.status}`);
        return [];
      }
      xml = await r.text();
    } catch (err) {
      console.warn(`[reddit] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }

    try {
      const feed = await parser.parseString(xml);
      const items: NewsItem[] = [];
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

        items.push({
          source: this.name,
          externalId,
          title,
          url: link,
          description: e.contentSnippet ?? null,
          author: e.creator ?? e.author ?? null,
          publishedAt,
        });
      }
      return items;
    } catch (err) {
      console.warn(`[reddit] parse failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
