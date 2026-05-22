/**
 * Substack Paid posts — browser-driven, uses saved auth state.
 *
 * Config: { pubUrl: "https://example.substack.com" }
 *
 * One-time setup:
 *   npm run capture:substack
 * That opens a Chromium window so you log in once. Cookies are saved to
 * data/auth/substack-auth.json and reused by every fetch.
 *
 * Without the auth file we still return the public posts (free/preview content).
 */
import type { NewsItem } from "./base.js";
import { authPath, hasAuth, newContext } from "./browser-pool.js";

interface SubstackConfig {
  pubUrl?: string;
}

function parseConfig(json: string): SubstackConfig {
  try {
    return JSON.parse(json || "{}");
  } catch {
    return {};
  }
}

function normalizePub(url: string): string {
  let u = url.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//.test(u)) u = `https://${u}`;
  return u;
}

export async function fetchSubstackPaid(
  sourceId: number,
  configJson: string
): Promise<NewsItem[]> {
  const cfg = parseConfig(configJson);
  if (!cfg.pubUrl) return [];
  const pub = normalizePub(cfg.pubUrl);

  const auth = authPath("substack");
  const ctx = await newContext({ authFile: hasAuth("substack") ? auth : undefined });
  const page = await ctx.newPage();
  try {
    await page.goto(`${pub}/archive?sort=new`, { waitUntil: "domcontentloaded", timeout: 25_000 });
    // Wait for post-preview anchors. Substack's exact selectors drift; we use a broad set.
    await page
      .waitForSelector('a[href*="/p/"]', { timeout: 8_000 })
      .catch(() => undefined);

    type Raw = { href: string; title: string; excerpt: string; date: string };
    const raw: Raw[] = await page.$$eval('a[href*="/p/"]', (els) => {
      const seen = new Set<string>();
      const out: Raw[] = [];
      for (const el of els as HTMLAnchorElement[]) {
        if (seen.has(el.href)) continue;
        seen.add(el.href);
        const title = (el.querySelector("h3, h4, .post-preview-title")?.textContent ?? "")
          .trim();
        if (!title) continue;
        const excerpt = (el.querySelector(".post-preview-description, p")?.textContent ?? "")
          .trim();
        const date = (el.querySelector("time")?.getAttribute("datetime") ?? "")
          .trim();
        out.push({ href: el.href, title, excerpt, date });
        if (out.length >= 25) break;
      }
      return out;
    });

    const items: NewsItem[] = [];
    for (const r of raw) {
      let publishedAt: Date | null = null;
      if (r.date) {
        const d = new Date(r.date);
        if (!Number.isNaN(d.getTime())) publishedAt = d;
      }
      items.push({
        source: `custom_substack_paid_${sourceId}`,
        externalId: r.href,
        title: r.title,
        url: r.href,
        description: r.excerpt || null,
        publishedAt,
      });
    }
    return items;
  } catch (err) {
    console.warn(`[substack_paid ${sourceId}] fetch failed for ${pub}:`, (err as Error).message);
    return [];
  } finally {
    await ctx.close().catch(() => undefined);
  }
}
