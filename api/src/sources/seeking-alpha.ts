/**
 * Seeking Alpha — per-ticker free articles + analyst commentary.
 *
 * SA's site is heavily JS-rendered and gates non-browsers. Playwright fetches the
 * /symbol/<ticker>/news (and /symbol/<ticker>/analysis) pages and extracts article
 * tiles. Premium articles show as headlines with truncated bodies — same as a logged-out
 * paying user sees.
 *
 * For full premium content, capture auth via a separate script (TODO):
 *   npm run capture:seekingalpha
 * and the source will reuse those cookies.
 */
import type { NewsItem, Source } from "./base.js";
import { authPath, hasAuth, newContext } from "./browser-pool.js";

const PAGES = (symbol: string) => [
  `https://seekingalpha.com/symbol/${encodeURIComponent(symbol)}/news`,
  `https://seekingalpha.com/symbol/${encodeURIComponent(symbol)}/analysis`,
];

let warnedBlocked = false;

export class SeekingAlphaSource implements Source {
  readonly name = "seeking_alpha";
  readonly enabled = true;

  async fetch(symbol: string): Promise<NewsItem[]> {
    const auth = authPath("seekingalpha");
    const ctx = await newContext({ authFile: hasAuth("seekingalpha") ? auth : undefined });
    const items: NewsItem[] = [];
    const seen = new Set<string>();

    for (const url of PAGES(symbol)) {
      const page = await ctx.newPage();
      try {
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20_000 });
        // SA renders article cards lazily. Wait briefly for any link with /article/ pattern.
        await page.waitForSelector('a[href*="/article/"]', { timeout: 6_000 }).catch(() => undefined);

        type Raw = { href: string; title: string; date: string; author: string };
        const raw: Raw[] = await page.$$eval('a[href*="/article/"]', (els) => {
          const out: Raw[] = [];
          for (const el of els as HTMLAnchorElement[]) {
            const title = (el.textContent ?? "").trim();
            if (!title || title.length < 12) continue;
            const href = new URL(el.href, "https://seekingalpha.com").toString();
            if (out.some((o) => o.href === href)) continue;
            const article = el.closest("article, li, div");
            const date = (article?.querySelector("time")?.getAttribute("datetime") ?? "").trim();
            const author = (article?.querySelector('a[href*="/author/"]')?.textContent ?? "").trim();
            out.push({ href, title, date, author });
            if (out.length >= 20) break;
          }
          return out;
        });

        for (const r of raw) {
          if (seen.has(r.href)) continue;
          seen.add(r.href);
          let publishedAt: Date | null = null;
          if (r.date) {
            const d = new Date(r.date);
            if (!Number.isNaN(d.getTime())) publishedAt = d;
          }
          const isAnalysis = url.endsWith("/analysis");
          items.push({
            source: this.name,
            externalId: r.href,
            title: isAnalysis ? `[Analysis] ${r.title}` : r.title,
            url: r.href,
            description: isAnalysis
              ? "Seeking Alpha analyst piece"
              : "Seeking Alpha news",
            author: r.author || (isAnalysis ? "SA Analysis" : "Seeking Alpha"),
            publishedAt,
          });
        }
      } catch (err) {
        const msg = (err as Error).message;
        if (msg.includes("ERR_ABORTED") || msg.includes("browser has been closed")) {
          if (!warnedBlocked) {
            warnedBlocked = true;
            console.warn(
              "[seeking_alpha] Cloudflare is blocking the stealth browser. " +
                "Skipping further attempts this session. " +
                "Workarounds: residential proxy, Camoufox, or auth-state capture."
            );
          }
        } else {
          console.warn(`[seeking_alpha] ${url} failed:`, msg);
        }
      } finally {
        await page.close().catch(() => undefined);
      }
    }

    await ctx.close().catch(() => undefined);
    return items;
  }
}
