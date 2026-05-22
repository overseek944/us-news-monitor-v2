import * as cheerio from "cheerio";
import http from "node:http";
import type { NewsItem, Source } from "./base.js";

// Node's native fetch (undici) has trouble with openinsider.com's IPv6 + Happy-Eyeballs
// fallback. Use the raw http module with family: 4 to force IPv4 and bypass undici.
function rawGet(url: URL): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        host: url.hostname,
        path: url.pathname + url.search,
        family: 4,
        headers: { "User-Agent": "Mozilla/5.0 (US News Monitor)", Accept: "text/html" },
        timeout: 15000,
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

function urlFor(symbol: string, scheme: "http" | "https"): string {
  return (
    `${scheme}://openinsider.com/screener?s=${encodeURIComponent(symbol)}` +
    `&fd=30&fdr=&td=0&tdr=&fdlyl=&fdlyh=&daysago=30` +
    `&xp=1&xs=1&vl=&vh=&ocl=&och=&sic1=-1&sicl=100&sich=9999` +
    `&grp=0&nfl=&nfh=&nil=&nih=&nol=&noh=&v2l=&v2h=&oc2l=&oc2h=` +
    `&sortcol=0&cnt=50&page=1`
  );
}

function classify(tradeType: string): { normalized: string; tag: string } {
  if (tradeType.includes("Purchase")) return { normalized: "PURCHASE", tag: "INSIDER BUY" };
  if (tradeType.includes("Sale")) return { normalized: "SALE", tag: "INSIDER SELL" };
  if (tradeType.includes("Award")) return { normalized: "AWARD", tag: "AWARD" };
  if (tradeType.includes("Exercise")) return { normalized: "OPTION-EX", tag: "OPTION-EX" };
  return { normalized: tradeType, tag: tradeType };
}

export class OpenInsiderSource implements Source {
  readonly name = "openinsider";
  readonly enabled = true;

  async fetch(symbol: string): Promise<NewsItem[]> {
    const urlUsed = urlFor(symbol, "http");
    let html: string;
    try {
      const r = await rawGet(new URL(urlUsed));
      if (r.status !== 200) {
        console.warn(`[openinsider] http ${r.status} for ${symbol}`);
        return [];
      }
      html = r.body;
    } catch (err) {
      console.warn(`[openinsider] fetch failed for ${symbol}:`, (err as Error).message);
      return [];
    }
    try {
      const $ = cheerio.load(html);
      const table = $("table.tinytable").first();
      if (table.length === 0) return [];

      const items: NewsItem[] = [];
      table.find("tbody tr").each((_, row) => {
        const cells = $(row).find("td");
        if (cells.length < 13) return;
        const filingDate = $(cells[1]).text().trim();
        const tradeDate = $(cells[2]).text().trim();
        const insider = $(cells[5]).text().trim();
        const title = $(cells[6]).text().trim();
        const tradeType = $(cells[7]).text().trim();
        const price = $(cells[8]).text().trim();
        const qty = $(cells[9]).text().trim();
        const value = $(cells[12]).text().trim();
        let link = $(cells[1]).find("a").attr("href") ?? "";
        if (link.startsWith("/")) link = `http://openinsider.com${link}`;

        const { normalized, tag } = classify(tradeType);
        const headline = `${tag}: ${insider} (${title}) — ${qty} shares @ ${price} = ${value}`;
        const description = `Trade date ${tradeDate} · Filed ${filingDate} · ${normalized}`;

        let publishedAt: Date | null = null;
        const dayOnly = filingDate.split(" ")[0];
        if (dayOnly) {
          const d = new Date(dayOnly);
          if (!Number.isNaN(d.getTime())) publishedAt = d;
        }

        const externalId = `${symbol}|${filingDate}|${insider}|${tradeType}|${qty}`;
        items.push({
          source: this.name,
          externalId,
          title: headline,
          url: link || urlUsed,
          description,
          author: insider,
          publishedAt,
          extra: { tradeType: normalized, qty, value },
        });
      });
      return items;
    } catch (err) {
      console.warn(`[openinsider] parse failed for ${symbol}:`, (err as Error).message);
      return [];
    }
  }
}
