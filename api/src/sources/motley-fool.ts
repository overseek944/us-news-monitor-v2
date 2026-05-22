/**
 * Motley Fool — earnings call transcripts + Fool articles, surfaced via Google News
 * with a site:fool.com filter. We use Google's stable indexing instead of scraping
 * Fool's site directly because their URL structure changes often.
 *
 * Transcripts get a [Transcript] tag in the title so they're easy to spot/filter.
 */
import Parser from "rss-parser";
import type { NewsItem, Source } from "./base.js";

const parser = new Parser({
  headers: { "User-Agent": "Mozilla/5.0 (US News Monitor)" },
});

const FEED_URL = "https://news.google.com/rss/search?q={query}&hl=en-US&gl=US&ceid=US:en";

export class MotleyFoolSource implements Source {
  readonly name = "motley_fool";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    const terms = [`"${symbol}"`];
    if (companyName) {
      const cn = companyName
        .replace(", Inc.", "")
        .replace(" Inc.", "")
        .replace(" Corp", "")
        .trim();
      terms.push(`"${cn}"`);
    }
    const query = `(${terms.join(" OR ")}) site:fool.com when:30d`;
    const url = FEED_URL.replace("{query}", encodeURIComponent(query));

    try {
      const feed = await parser.parseURL(url);
      const items: NewsItem[] = [];
      for (const e of feed.items) {
        let title = (e.title ?? "").trim();
        const link = e.link ?? "";
        if (!title || !link) continue;
        const externalId = String(e.guid ?? e.id ?? link);

        // Drop trailing " - The Motley Fool" suffix Google News appends
        title = title.replace(/\s+-\s+The Motley Fool\s*$/i, "").trim();

        // Tag transcripts based on URL pattern + title heuristics
        const isTranscript =
          /transcript/i.test(title) || /transcript|call-transcripts/i.test(link);
        if (isTranscript && !title.startsWith("[Transcript]")) {
          title = `[Transcript] ${title}`;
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
          description: e.contentSnippet ?? "The Motley Fool",
          publishedAt,
          extra: isTranscript ? { kind: "transcript" } : {},
        });
      }
      return items;
    } catch (err) {
      console.warn(`[motley_fool] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
