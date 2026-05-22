import Parser from "rss-parser";
import type { NewsItem, Source } from "./base.js";

const parser = new Parser({
  headers: { "User-Agent": "Mozilla/5.0 (US News Monitor)" },
});

export class GoogleNewsSource implements Source {
  readonly name = "google_news";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    const parts: string[] = [`"${symbol} stock"`];
    if (companyName) parts.push(`"${companyName}"`);
    const query = `${parts.join(" OR ")} when:7d`;
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(
      query
    )}&hl=en-US&gl=US&ceid=US:en`;
    try {
      const feed = await parser.parseURL(url);
      const items: NewsItem[] = [];
      for (const e of feed.items) {
        let title = (e.title ?? "").trim();
        const link = e.link ?? "";
        if (!title || !link) continue;
        const externalId = String(e.guid ?? e.id ?? link);

        let author: string | null = null;
        const hyphenIdx = title.lastIndexOf(" - ");
        if (hyphenIdx > 0) {
          author = title.slice(hyphenIdx + 3);
          title = title.slice(0, hyphenIdx);
        }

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
          author,
          publishedAt,
        });
      }
      return items;
    } catch (err) {
      console.warn(`[google_news] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
