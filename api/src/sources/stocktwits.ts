import type { NewsItem, Source } from "./base.js";

const FOLLOWER_FLOOR = 200;

interface StMessage {
  id: number | string;
  body?: string;
  created_at?: string;
  user?: { username?: string; followers?: number };
  entities?: { sentiment?: { basic?: string } | null };
}

interface StResp {
  messages?: StMessage[];
}

export class StocktwitsSource implements Source {
  readonly name = "stocktwits";
  readonly enabled = true;

  async fetch(symbol: string): Promise<NewsItem[]> {
    const url = `https://api.stocktwits.com/api/2/streams/symbol/${encodeURIComponent(
      symbol
    )}.json?limit=30`;
    try {
      const r = await fetch(url, {
        headers: { "User-Agent": "us-news-monitor/0.2", Accept: "application/json" },
      });
      if (!r.ok) return [];
      const data = (await r.json()) as StResp;
      const items: NewsItem[] = [];
      for (const msg of data.messages ?? []) {
        const body = (msg.body ?? "").trim();
        if (!body) continue;
        const user = msg.user ?? {};
        const username = user.username ?? "?";
        const followers = user.followers ?? 0;
        const sentiment = (msg.entities?.sentiment?.basic ?? "").toLowerCase();

        if (!sentiment && followers < FOLLOWER_FLOOR) continue;

        let tag = "";
        if (sentiment === "bullish") tag = "[BULLISH] ";
        else if (sentiment === "bearish") tag = "[BEARISH] ";

        const title = `${tag}@${username} (${followers}f): ${body.slice(0, 140)}`;
        const externalId = `st:${msg.id}`;
        const link = `https://stocktwits.com/${username}/message/${msg.id}`;

        let publishedAt: Date | null = null;
        if (msg.created_at) {
          const d = new Date(msg.created_at);
          if (!Number.isNaN(d.getTime())) publishedAt = d;
        }

        items.push({
          source: this.name,
          externalId,
          title,
          url: link,
          description: body,
          author: `@${username}`,
          publishedAt,
          extra: { sentiment, followers },
        });
      }
      return items;
    } catch (err) {
      console.warn(`[stocktwits] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
