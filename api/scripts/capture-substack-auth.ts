/**
 * One-time interactive auth capture for Substack paid subscriptions.
 *
 * Usage:
 *   cd api && npm run capture:substack
 *
 * A real Chromium window opens. You log in to substack.com as you normally would
 * (Google SSO, email magic-link, password — whatever your account uses). Once
 * you're inside (URL contains "/home" or "/inbox"), close the window. We save
 * cookies + localStorage to data/auth/substack-auth.json. Every Substack Paid
 * source you add to the watchlist reuses this session.
 *
 * Re-run when sessions expire (typically every few weeks/months).
 */
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const AUTH_DIR = path.resolve(__dirname, "../../data/auth");
fs.mkdirSync(AUTH_DIR, { recursive: true });
const AUTH_FILE = path.join(AUTH_DIR, "substack-auth.json");

async function main() {
  console.log("\n  🔓  Substack auth capture\n");
  console.log("  A Chromium window will open.");
  console.log("  1. Log in normally (Google SSO, email magic link, etc.)");
  console.log("  2. Once you're on your home / inbox / a publication, close the window.");
  console.log("\n  Saving to:", AUTH_FILE, "\n");

  const browser = await chromium.launch({ headless: false });
  const ctx = await browser.newContext({
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
    viewport: { width: 1280, height: 800 },
  });
  const page = await ctx.newPage();
  await page.goto("https://substack.com/sign-in");

  // Wait until the user is signed in. Substack redirects to /home or a publication.
  // We poll the URL every second; once we detect a logged-in state, save and exit.
  let lastUrl = "";
  const startedAt = Date.now();
  while (Date.now() - startedAt < 10 * 60_000) {
    try {
      const url = page.url();
      if (url !== lastUrl) {
        lastUrl = url;
        console.log("  ↳", url);
      }
      // Heuristic: after sign-in Substack lands on /home, /inbox, or some publication root.
      if (
        url.endsWith("/home") ||
        url.endsWith("/inbox") ||
        /substack\.com\/(home|inbox|notes)/.test(url)
      ) {
        // Wait a moment for cookies to settle, then save
        await page.waitForTimeout(2_000);
        break;
      }
    } catch {
      // page closed
      break;
    }
    await new Promise((r) => setTimeout(r, 1_000));
    if (page.isClosed()) break;
  }

  await ctx.storageState({ path: AUTH_FILE });
  console.log("\n  ✓  Saved auth to", AUTH_FILE);
  console.log("  ✓  All Substack Paid sources will use this session.\n");
  await browser.close();
}

main().catch((e) => {
  console.error("Capture failed:", e);
  process.exit(1);
});
