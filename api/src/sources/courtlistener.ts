/**
 * CourtListener — Federal court filings (dockets + opinions).
 *
 * Free, no auth required. CourtListener is an open-source project that mirrors
 * the PACER federal docket system. It's strictly better than PACER for our use case:
 * no per-page fees, real REST API, sane search semantics.
 *
 * Signal value: litigation alerts. FTC suits, antitrust, IP disputes, class actions,
 * securities cases — these often pre-date the press release by days/weeks.
 */
import type { NewsItem, Source } from "./base.js";

const BASE = "https://www.courtlistener.com/api/rest/v4";

interface RecapHit {
  caseName?: string;
  dateFiled?: string;
  absolute_url?: string;
  docket_id?: number;
  court?: string;
  court_id?: string;
  description?: string;
  type?: string;
  party?: string[];
}

interface SearchResponse {
  results?: RecapHit[];
}

function clean(name: string | null): string {
  if (!name) return "";
  return name
    .replace(/, Inc\.$/, " Inc")
    .replace(/, Inc/, " Inc")
    .replace(/\s+Corp\.?$/, " Corp")
    .trim();
}

export class CourtListenerSource implements Source {
  readonly name = "courtlistener";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    const cn = clean(companyName);
    if (!cn || cn.length < 4) return [];

    // Search RECAP dockets where the company appears as a party in the last 180 days.
    const url =
      `${BASE}/search/?type=r&q=` +
      encodeURIComponent(`"${cn}"`) +
      `&order_by=dateFiled+desc&filed_after=` +
      new Date(Date.now() - 180 * 86400_000).toISOString().slice(0, 10);

    try {
      const r = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "us-news-monitor/0.3" },
      });
      if (!r.ok) {
        if (r.status !== 429) {
          console.warn(`[courtlistener] status ${r.status} for ${symbol}`);
        }
        return [];
      }
      const data = (await r.json()) as SearchResponse;
      const items: NewsItem[] = [];
      for (const hit of (data.results ?? []).slice(0, 25)) {
        const caseName = (hit.caseName ?? "").trim();
        if (!caseName) continue;
        const link = hit.absolute_url
          ? `https://www.courtlistener.com${hit.absolute_url}`
          : `https://www.courtlistener.com/?q=${encodeURIComponent(caseName)}`;
        const court = hit.court ?? hit.court_id ?? "Federal court";
        const dateFiled = hit.dateFiled ? new Date(hit.dateFiled) : null;
        items.push({
          source: this.name,
          externalId: String(hit.docket_id ?? link),
          title: `[Litigation] ${caseName}`,
          url: link,
          description: hit.description
            ? `${court} · ${hit.description}`
            : `Federal docket · ${court}`,
          author: court,
          publishedAt: dateFiled && !Number.isNaN(dateFiled.getTime()) ? dateFiled : null,
          extra: { docketId: hit.docket_id, type: hit.type },
        });
      }
      return items;
    } catch (err) {
      console.warn(`[courtlistener] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
