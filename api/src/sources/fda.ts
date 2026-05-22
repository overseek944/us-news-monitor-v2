/**
 * OpenFDA — Drug application submissions by sponsor name.
 *
 * Free, no auth, JSON API. Most useful for biotech / pharma tickers (PFE, MRK, LLY,
 * MRNA, BNTX, REGN, etc.). For non-pharma names this returns empty, which is fine.
 *
 * Drug approvals + label changes + adverse events are binary catalysts for biotech
 * — same caliber signal as 8-Ks for non-biotech. Worth surfacing.
 */
import https from "node:https";
import type { NewsItem, Source } from "./base.js";

const ENDPOINT = "https://api.fda.gov/drug/drugsfda.json";

// Node fetch (undici) chokes on api.fda.gov via IPv6 — use raw https with family:4
function rawHttpsGet(url: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.get(
      {
        host: u.hostname,
        path: u.pathname + u.search,
        family: 4,
        headers: { Accept: "application/json", "User-Agent": "us-news-monitor/0.3" },
        timeout: 12_000,
      },
      (res) => {
        let body = "";
        res.setEncoding("utf-8");
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy();
      reject(new Error("timeout"));
    });
  });
}

interface Submission {
  submission_status_date?: string;
  submission_class_code?: string;
  submission_status?: string;
  submission_number?: string;
  review_priority?: string;
}
interface Hit {
  application_number?: string;
  sponsor_name?: string;
  openfda?: { brand_name?: string[]; generic_name?: string[] };
  products?: Array<{ brand_name?: string; active_ingredients?: Array<{ name: string }> }>;
  submissions?: Submission[];
}
interface Resp {
  results?: Hit[];
}

function sanitize(name: string): string {
  // OpenFDA's sponsor field uses uppercase, no ", Inc." — strip suffixes
  return name
    .toUpperCase()
    .replace(/,? INC\.?$/, "")
    .replace(/,? CORP\.?$/, "")
    .replace(/,? CORPORATION$/, "")
    .replace(/,? LTD\.?$/, "")
    .replace(/,? PLC$/, "")
    .replace(/[,]/g, "")
    .trim();
}

export class FdaSource implements Source {
  readonly name = "fda_openfda";
  readonly enabled = true;

  async fetch(symbol: string, companyName: string | null): Promise<NewsItem[]> {
    if (!companyName) return [];
    const sponsor = sanitize(companyName);
    if (sponsor.length < 4) return [];

    // Search by sponsor only. OpenFDA's drugsfda endpoint 500s when you AND a date-range
    // against the nested submissions field. We instead grab ~50 entries, then filter to
    // recent submissions ourselves in code below.
    // Manually escape: keep `+` as space, encode quotes only.
    const search = `sponsor_name:"${sponsor}"`.replace(/"/g, "%22");
    const url = `${ENDPOINT}?search=${search}&limit=50`;
    const recentCutoff = Date.now() - 365 * 86400_000;

    let data: Resp;
    try {
      const r = await rawHttpsGet(url);
      if (r.status !== 200) {
        // 404 just means no matches — common for non-pharma names
        if (r.status !== 404) {
          console.warn(`[fda] status ${r.status} for ${symbol}`);
        }
        return [];
      }
      data = JSON.parse(r.body) as Resp;
    } catch (err) {
      console.warn(`[fda] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
    try {
      const items: NewsItem[] = [];
      const seen = new Set<string>();

      for (const hit of data.results ?? []) {
        if (!hit.application_number) continue;
        const brand =
          hit.openfda?.brand_name?.[0] ??
          hit.products?.[0]?.brand_name ??
          hit.openfda?.generic_name?.[0] ??
          hit.products?.[0]?.active_ingredients?.[0]?.name ??
          hit.application_number;

        const subs = (hit.submissions ?? []).sort((a, b) =>
          (b.submission_status_date ?? "").localeCompare(a.submission_status_date ?? "")
        );
        const latest = subs[0];
        if (!latest?.submission_status_date) continue;

        const externalId = `${hit.application_number}:${latest.submission_number ?? ""}`;
        if (seen.has(externalId)) continue;
        seen.add(externalId);

        const dateRaw = latest.submission_status_date; // YYYYMMDD
        const isoDate =
          dateRaw.length === 8
            ? `${dateRaw.slice(0, 4)}-${dateRaw.slice(4, 6)}-${dateRaw.slice(6, 8)}`
            : dateRaw;
        const publishedAt = new Date(isoDate);
        // Skip very-old submissions; we only want recent FDA activity.
        if (!Number.isNaN(publishedAt.getTime()) && publishedAt.getTime() < recentCutoff) continue;

        const status = latest.submission_status ?? "Update";
        const priority = latest.review_priority ? ` · ${latest.review_priority} review` : "";
        const cls = latest.submission_class_code ?? "";

        items.push({
          source: this.name,
          externalId,
          title: `[FDA] ${status} — ${brand} (${hit.application_number}${
            cls ? ` · ${cls}` : ""
          })${priority}`,
          url: `https://www.accessdata.fda.gov/scripts/cder/daf/index.cfm?event=overview.process&ApplNo=${hit.application_number}`,
          description: `Sponsor: ${hit.sponsor_name ?? sponsor} · Status date: ${isoDate}`,
          author: hit.sponsor_name ?? sponsor,
          publishedAt: Number.isNaN(publishedAt.getTime()) ? null : publishedAt,
          extra: {
            applicationNumber: hit.application_number,
            submissionClass: cls,
            status,
          },
        });
      }
      return items;
    } catch (err) {
      console.warn(`[fda] parse failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
