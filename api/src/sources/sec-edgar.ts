import Parser from "rss-parser";
import type { NewsItem, Source } from "./base.js";

const USER_AGENT = process.env.SEC_USER_AGENT ?? "US News Monitor contact@example.com";

const FEED_URL = (cik: string) =>
  `https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=${cik}` +
  `&type=&dateb=&owner=include&count=20&output=atom`;

const FORM_BLURBS: Record<string, string> = {
  "8-K": "Material event — read this first",
  "10-K": "Annual report",
  "10-Q": "Quarterly report",
  "S-1": "IPO/registration statement",
  "4": "Insider trade (Form 4)",
  "3": "Initial insider ownership (Form 3)",
  "5": "Annual insider ownership (Form 5)",
  "DEF 14A": "Proxy statement",
  "SC 13D": "Activist >5% stake",
  "SC 13G": "Passive >5% stake",
};

const parser = new Parser({
  headers: { "User-Agent": USER_AGENT, Accept: "application/atom+xml" },
});

export class SecEdgarSource implements Source {
  readonly name = "sec_edgar";
  readonly enabled = true;

  async fetch(symbol: string, _name: string | null, cik: string | null): Promise<NewsItem[]> {
    if (!cik) return [];
    try {
      const feed = await parser.parseURL(FEED_URL(cik));
      const items: NewsItem[] = [];
      for (const e of feed.items) {
        const title = (e.title ?? "").trim();
        const link = e.link ?? "";
        const id = e.guid ?? e.id ?? link;
        if (!title || !link) continue;

        const formType = title.split(" - ")[0]?.trim() ?? "";
        const blurb = FORM_BLURBS[formType] ?? "SEC filing";
        const description = `[${formType}] ${blurb}`;

        let publishedAt: Date | null = null;
        const dateStr = e.isoDate ?? e.pubDate;
        if (dateStr) {
          const d = new Date(dateStr);
          if (!Number.isNaN(d.getTime())) publishedAt = d;
        }

        items.push({
          source: this.name,
          externalId: String(id),
          title,
          url: link,
          description,
          publishedAt,
          extra: { formType },
        });
      }
      return items;
    } catch (err) {
      console.warn(`[sec_edgar] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
