import Parser from "rss-parser";
import type { NewsItem, Source } from "./base.js";

const WIRE_SITES = ["businesswire.com", "globenewswire.com", "prnewswire.com", "accesswire.com"];
const parser = new Parser({
  headers: { "User-Agent": "Mozilla/5.0 (US News Monitor)" },
});

export class PressWiresSource implements Source {
  readonly name = "press_wires";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    const terms: string[] = [`"${symbol}"`];
    if (companyName) {
      const cn = companyName
        .replace(", Inc.", "")
        .replace(" Inc.", "")
        .replace(" Corp", "")
        .trim();
      terms.push(`"${cn}"`);
    }
    const sitePart = WIRE_SITES.map((s) => `site:${s}`).join(" OR ");
    const query = `(${terms.join(" OR ")}) (${sitePart}) when:14d`;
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

        let wire: string | null = null;
        const hyphenIdx = title.lastIndexOf(" - ");
        if (hyphenIdx > 0) {
          wire = title.slice(hyphenIdx + 3);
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
          description: e.contentSnippet ?? "Primary-source press release",
          author: wire,
          publishedAt,
        });
      }
      return items;
    } catch (err) {
      console.warn(`[press_wires] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
