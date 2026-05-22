/**
 * Shared Chromium instance for browser-driven sources.
 *
 * - Lazy launched on first use, kept warm across polls.
 * - Each fetch gets its own fresh context (cookies/localStorage isolated).
 * - For paid Substack and similar, pass a storageState path (data/<name>-auth.json).
 *   The storage state is captured one-time via `npm run capture:substack` (or your own
 *   capture script) and reused for every subsequent fetch.
 */
import { type Browser, type BrowserContext, type chromium as PlaywrightChromium } from "playwright";
import { chromium as stealthChromium } from "playwright-extra";
// @ts-expect-error — puppeteer-extra-plugin-stealth ships untyped CJS
import StealthPlugin from "puppeteer-extra-plugin-stealth";
import fs from "node:fs";
import path from "node:path";

// Wire the stealth plugin into the playwright-extra Chromium. Removes
// navigator.webdriver, fixes plugins/languages/Chrome runtime, and patches a dozen
// other fingerprint signals that Cloudflare/DataDome/PerimeterX use to block bots.
stealthChromium.use(StealthPlugin());
const chromium = stealthChromium as unknown as typeof PlaywrightChromium;
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const AUTH_DIR = path.resolve(__dirname, "../../../data/auth");
fs.mkdirSync(AUTH_DIR, { recursive: true });

const STEALTH_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";

let browser: Browser | null = null;
let launchPromise: Promise<Browser> | null = null;

export async function getBrowser(): Promise<Browser> {
  if (browser && browser.isConnected()) return browser;
  if (!launchPromise) {
    launchPromise = chromium
      .launch({
        headless: true,
        args: [
          "--no-sandbox",
          "--disable-blink-features=AutomationControlled",
          "--disable-features=IsolateOrigins,site-per-process",
          "--disable-dev-shm-usage",
        ],
      })
      .then((b) => {
        browser = b;
        b.on("disconnected", () => {
          browser = null;
          launchPromise = null;
        });
        return b;
      });
  }
  return launchPromise;
}

export async function newContext(opts: { authFile?: string } = {}): Promise<BrowserContext> {
  const b = await getBrowser();
  const ctxOpts: Parameters<typeof b.newContext>[0] = {
    userAgent: STEALTH_UA,
    viewport: { width: 1280, height: 800 },
    locale: "en-US",
    timezoneId: "America/New_York",
    extraHTTPHeaders: {
      "Accept-Language": "en-US,en;q=0.9",
    },
  };
  if (opts.authFile && fs.existsSync(opts.authFile)) {
    ctxOpts.storageState = opts.authFile;
  }
  const ctx = await b.newContext(ctxOpts);
  // Light-touch stealth: remove the automation flag that triggers easy bot detection.
  await ctx.addInitScript(() => {
    Object.defineProperty(navigator, "webdriver", { get: () => undefined });
  });
  return ctx;
}

export function authPath(name: string): string {
  return path.join(AUTH_DIR, `${name}-auth.json`);
}

export function hasAuth(name: string): boolean {
  return fs.existsSync(authPath(name));
}

export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close().catch(() => undefined);
    browser = null;
    launchPromise = null;
  }
}
