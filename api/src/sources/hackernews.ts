import type { NewsItem, Source } from "./base.js";

interface AlgoliaHit {
  objectID: string;
  title?: string;
  story_title?: string;
  url?: string | null;
  author?: string;
  points?: number;
  num_comments?: number;
  created_at_i?: number;
}

interface AlgoliaResp {
  hits: AlgoliaHit[];
}

export class HackerNewsSource implements Source {
  readonly name = "hackernews";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    const q = companyName ?? symbol;
    const url = `http://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(
      q
    )}&tags=story&hitsPerPage=30`;
    try {
      const r = await fetch(url);
      if (!r.ok) return [];
      const data = (await r.json()) as AlgoliaResp;
      const items: NewsItem[] = [];
      for (const h of data.hits ?? []) {
        const title = (h.title ?? h.story_title ?? "").trim();
        if (!title || !h.objectID) continue;
        const link = h.url || `https://news.ycombinator.com/item?id=${h.objectID}`;
        const points = h.points ?? 0;
        const comments = h.num_comments ?? 0;
        const desc = `${points} points · ${comments} comments on Hacker News`;
        let publishedAt: Date | null = null;
        if (h.created_at_i) publishedAt = new Date(h.created_at_i * 1000);

        items.push({
          source: this.name,
          externalId: String(h.objectID),
          title,
          url: link,
          description: desc,
          author: h.author ?? null,
          publishedAt,
          extra: { points, comments },
        });
      }
      return items;
    } catch (err) {
      console.warn(`[hackernews] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
