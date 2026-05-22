import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_FILE = path.resolve(__dirname, "../../../data/sec_tickers.json");
const URL = "https://www.sec.gov/files/company_tickers.json";

const USER_AGENT = process.env.SEC_USER_AGENT ?? "US News Monitor contact@example.com";

interface TickerInfo {
  cik: string;
  name: string;
}

let cache: Map<string, TickerInfo> | null = null;

async function loadRemote(): Promise<Record<string, { cik_str: number; ticker: string; title: string }>> {
  const r = await fetch(URL, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!r.ok) throw new Error(`SEC ticker fetch ${r.status}`);
  return r.json();
}

function normalize(raw: Record<string, { cik_str: number; ticker: string; title: string }>): Map<string, TickerInfo> {
  const m = new Map<string, TickerInfo>();
  for (const v of Object.values(raw)) {
    if (!v.ticker) continue;
    m.set(v.ticker.toUpperCase(), {
      cik: String(v.cik_str).padStart(10, "0"),
      name: v.title,
    });
  }
  return m;
}

export async function getTickerMap(): Promise<Map<string, TickerInfo>> {
  if (cache) return cache;
  if (fs.existsSync(CACHE_FILE)) {
    try {
      const raw = JSON.parse(fs.readFileSync(CACHE_FILE, "utf-8"));
      cache = normalize(raw);
      if (cache.size > 0) return cache;
    } catch {
      // fall through to refetch
    }
  }
  const raw = await loadRemote();
  fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(raw));
  cache = normalize(raw);
  return cache;
}

export async function lookupTicker(symbol: string): Promise<TickerInfo | null> {
  const m = await getTickerMap();
  return m.get(symbol.toUpperCase()) ?? null;
}
