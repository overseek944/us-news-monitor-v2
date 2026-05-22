import Parser from "rss-parser";
import type { NewsItem, Source } from "./base.js";

const parser = new Parser({
  headers: { "User-Agent": "Mozilla/5.0 (US News Monitor)" },
});

export class YahooFinanceSource implements Source {
  readonly name = "yahoo_finance";
  readonly enabled = true;

  async fetch(symbol: string): Promise<NewsItem[]> {
    const url = `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${encodeURIComponent(
      symbol
    )}&region=US&lang=en-US`;
    try {
      const feed = await parser.parseURL(url);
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
          description: e.contentSnippet ?? e.content ?? null,
          publishedAt,
        });
      }
      return items;
    } catch (err) {
      console.warn(`[yahoo_finance] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
