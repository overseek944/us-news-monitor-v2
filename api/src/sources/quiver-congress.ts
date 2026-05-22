/**
 * Quiver Quantitative — Congressional Trading.
 *
 * Scrapes the free per-ticker congressional trading table. High-signal alt-data:
 * Members of Congress have to disclose stock trades within 45 days under the STOCK Act,
 * and historically have shown an information edge over the market.
 *
 * No auth. JS-rendered, so we use Playwright.
 */
import type { NewsItem, Source } from "./base.js";
import { newContext } from "./browser-pool.js";

const URL_TMPL = (symbol: string) => `https://www.quiverquant.com/stock/${encodeURIComponent(symbol)}`;

let warnedBlocked = false;

export class QuiverCongressSource implements Source {
  readonly name = "quiver_congress";
  readonly enabled = true;

  async fetch(symbol: string): Promise<NewsItem[]> {
    const ctx = await newContext();
    const page = await ctx.newPage();
    try {
      await page.goto(URL_TMPL(symbol), { waitUntil: "domcontentloaded", timeout: 20_000 });
      // The Congress trading table appears in a section labeled "Congressional Trading".
      // Wait for any table row to render — selectors change so we look broadly.
      await page
        .waitForSelector(
          "table tbody tr, [class*='congress'] tbody tr, [data-section*='congress']",
          { timeout: 6_000 }
        )
        .catch(() => undefined);

      type Raw = { politician: string; chamber: string; party: string; tx: string; date: string; amount: string };
      const rows: Raw[] = await page.$$eval(
        "table tbody tr",
        (trs) => {
          const out: Raw[] = [];
          for (const tr of trs as HTMLTableRowElement[]) {
            const cells = Array.from(tr.querySelectorAll("td")).map((c) => c.textContent?.trim() ?? "");
            if (cells.length < 4) continue;
            // Quiver layout (changes): we look for a row that includes a date and a $ amount
            const looksLikeDate = cells.some((c) => /^\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}/.test(c));
            const looksLikeAmount = cells.some((c) => /\$\s?[\d,]+/.test(c));
            const looksLikeTx = cells.some((c) => /purchase|sale|sell|buy/i.test(c));
            if (!looksLikeDate || !(looksLikeAmount || looksLikeTx)) continue;

            out.push({
              politician: cells[0] ?? "",
              chamber: cells[1] ?? "",
              party: cells[2] ?? "",
              tx: cells.find((c) => /purchase|sale|sell|buy/i.test(c)) ?? "",
              date: cells.find((c) => /^\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}/.test(c)) ?? "",
              amount: cells.find((c) => /\$\s?[\d,]+/.test(c)) ?? "",
            });
            if (out.length >= 20) break;
          }
          return out;
        }
      );

      const items: NewsItem[] = [];
      for (const r of rows) {
        if (!r.politician) continue;
        let publishedAt: Date | null = null;
        if (r.date) {
          const d = new Date(r.date);
          if (!Number.isNaN(d.getTime())) publishedAt = d;
        }
        const action = r.tx.toLowerCase().includes("purchase") ? "BUY" : r.tx.toLowerCase().includes("sale") ? "SELL" : r.tx.toUpperCase();
        const title = `[Congress ${action}] ${r.politician}${r.chamber ? ` (${r.chamber})` : ""}${
          r.amount ? ` · ${r.amount}` : ""
        }`;
        const externalId = `quiver:${r.politician}:${r.date}:${r.tx}:${r.amount}`;
        items.push({
          source: this.name,
          externalId,
          title,
          url: URL_TMPL(symbol),
          description: `${r.party ?? ""} ${r.chamber ?? ""} · trade ${r.date}`,
          author: r.politician,
          publishedAt,
        });
      }
      return items;
    } catch (err) {
      const msg = (err as Error).message;
      if (msg.includes("ERR_ABORTED") || msg.includes("browser has been closed")) {
        if (!warnedBlocked) {
          warnedBlocked = true;
          console.warn(
            "[quiver_congress] Cloudflare is blocking the stealth browser. " +
              "Skipping further attempts this session. " +
              "Workarounds: residential proxy or Camoufox."
          );
        }
      } else {
        console.warn(`[quiver_congress] fetch failed for ${symbol}:`, msg);
      }
      return [];
    } finally {
      await ctx.close().catch(() => undefined);
    }
  }
}
