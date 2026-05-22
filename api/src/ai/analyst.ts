import { spawn } from "node:child_process";

export const PER_TICKER_SCORE_CAP = 12;
const MAX_CONCURRENT = 2;
const CLAUDE_TIMEOUT_MS = 45_000;

export interface RecentCandidate {
  id: number;
  title: string;
  thesisImpact: string | null;
  sentiment: string | null;
}

const SYSTEM_PREAMBLE =
  "You are a senior equity research analyst. For each article, score it for an investor in the named " +
  "US-listed company AND judge whether it is a duplicate of any recently-scored article. " +
  "Reply with STRICT JSON only — no prose, no markdown fences, no commentary.\n\n" +
  "Schema: " +
  '{"relevance": int 0-10, "sentiment": "bullish"|"bearish"|"neutral", ' +
  '"category": "filing"|"earnings"|"product"|"management"|"regulatory"|"macro"|"competitor"|"rumor"|"analyst"|"other", ' +
  '"thesis_impact": string (one sentence on why this matters to an investor thesis; "no thesis impact" if irrelevant), ' +
  '"novelty": int 0-10, ' +
  '"duplicate_of": null OR int 1-N (see DUPLICATE DETECTION below)}\n\n' +
  "relevance=0 if not actually about the company.\n\n" +
  "DUPLICATE DETECTION:\n" +
  'If "recent articles for this company" are provided, judge whether this NEW article reports the SAME UNDERLYING EVENT as any of them (same factual development, same time period, same outcome, AND broadly the same sentiment/take — even if different publisher/wording).\n' +
  'If it is a duplicate of recent article #N, return "duplicate_of": N (1-based index).\n' +
  'If it is a genuinely new/distinct event, return "duplicate_of": null.\n' +
  "Examples that ARE duplicates:\n" +
  '  • "Nvidia beats Q1 estimates" vs "NVDA Q1 earnings top consensus - CNBC" → SAME event\n' +
  '  • "Apple unveils Vision Pro 2" vs "AAPL launches new Vision Pro at WWDC" → SAME event\n' +
  "Examples that are NOT duplicates:\n" +
  '  • "NVDA Q1 earnings beat" vs "Nvidia announces new chip" → DIFFERENT events\n' +
  '  • "AAPL beats earnings" (bullish) vs "AAPL guidance disappoints" (bearish) → DIFFERENT (sentiments diverge → different facets)';

function buildPrompt(args: {
  symbol: string;
  name: string | null;
  title: string;
  description: string | null;
  source: string;
  recentArticles?: RecentCandidate[];
}): string {
  const namePart = args.name ? ` (${args.name})` : "";
  const desc = (args.description ?? "").trim().slice(0, 1200);
  const recents = args.recentArticles ?? [];
  let recentsBlock = "";
  if (recents.length > 0) {
    recentsBlock =
      `\nRecent articles for ${args.symbol} (1-based index for "duplicate_of"):\n` +
      recents
        .map((r, i) => {
          const ti = (r.thesisImpact ?? "").trim().slice(0, 180);
          const sentTag = r.sentiment ? ` [${r.sentiment}]` : "";
          return `  ${i + 1}.${sentTag} ${r.title}${ti ? ` — ${ti}` : ""}`;
        })
        .join("\n") +
      "\n";
  }
  return (
    `${SYSTEM_PREAMBLE}\n\n` +
    `Company: ${args.symbol}${namePart}\n` +
    `Source: ${args.source}\n` +
    `Title: ${args.title}\n` +
    `Description: ${desc}\n` +
    recentsBlock +
    "\nRespond with JSON only."
  );
}

function stripFences(text: string): string {
  let t = text.trim();
  if (t.startsWith("```")) {
    const firstNl = t.indexOf("\n");
    if (firstNl !== -1) t = t.slice(firstNl + 1);
    if (t.trimEnd().endsWith("```")) {
      t = t.trimEnd().slice(0, -3).trim();
    }
  }
  return t.trim();
}

class Semaphore {
  private permits: number;
  private waiters: Array<() => void> = [];
  constructor(n: number) {
    this.permits = n;
  }
  async acquire(): Promise<void> {
    if (this.permits > 0) {
      this.permits--;
      return;
    }
    await new Promise<void>((resolve) => this.waiters.push(resolve));
    this.permits--;
  }
  release(): void {
    this.permits++;
    const next = this.waiters.shift();
    if (next) next();
  }
}

const sem = new Semaphore(MAX_CONCURRENT);

export interface ArticleScore {
  relevance: number;
  sentiment: string;
  category: string;
  thesisImpact: string;
  novelty: number;
  /** 1-based index into the recentArticles passed in (null if not a duplicate). */
  duplicateOfIndex: number | null;
}

async function runClaude(prompt: string): Promise<string | null> {
  return new Promise((resolve) => {
    const proc = spawn(
      "claude",
      ["-p", prompt, "--model", "claude-haiku-4-5", "--output-format", "json"],
      { stdio: ["ignore", "pipe", "pipe"] }
    );
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      proc.kill("SIGKILL");
      resolve(null);
    }, CLAUDE_TIMEOUT_MS);
    proc.stdout.on("data", (b) => (stdout += b.toString()));
    proc.stderr.on("data", (b) => (stderr += b.toString()));
    proc.on("error", () => {
      clearTimeout(timer);
      resolve(null);
    });
    proc.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        console.warn(`[claude] rc=${code}: ${stderr.slice(0, 300)}`);
        resolve(null);
        return;
      }
      try {
        const outer = JSON.parse(stdout);
        resolve(typeof outer.result === "string" ? outer.result : null);
      } catch {
        resolve(null);
      }
    });
  });
}

let claudeAvailable: boolean | null = null;
async function detectClaude(): Promise<boolean> {
  if (claudeAvailable !== null) return claudeAvailable;
  claudeAvailable = await new Promise<boolean>((resolve) => {
    const proc = spawn("claude", ["--version"], { stdio: ["ignore", "pipe", "ignore"] });
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => resolve(code === 0));
  });
  console.log(`[ai] claude CLI ${claudeAvailable ? "detected" : "not on PATH; scoring disabled"}`);
  return claudeAvailable;
}

export async function isAiEnabled(): Promise<boolean> {
  return detectClaude();
}

export async function scoreArticle(args: {
  symbol: string;
  name: string | null;
  title: string;
  description: string | null;
  source: string;
  recentArticles?: RecentCandidate[];
}): Promise<ArticleScore | null> {
  if (!(await detectClaude())) return null;

  const prompt = buildPrompt(args);
  await sem.acquire();
  let raw: string | null = null;
  try {
    raw = await runClaude(prompt);
  } finally {
    sem.release();
  }
  if (!raw) return null;

  const text = stripFences(raw);
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(text);
  } catch {
    console.warn(`[ai] non-JSON output for ${args.symbol}: ${text.slice(0, 200)}`);
    return null;
  }

  const clampInt = (v: unknown): number => {
    const n = typeof v === "number" ? v : parseInt(String(v ?? 0), 10);
    return Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : 0;
  };

  // Parse duplicate_of: must be 1-based int within recentArticles range, else null
  let duplicateOfIndex: number | null = null;
  const rawDup = data.duplicate_of;
  if (rawDup !== null && rawDup !== undefined) {
    const n = typeof rawDup === "number" ? rawDup : parseInt(String(rawDup), 10);
    if (
      Number.isFinite(n) &&
      n >= 1 &&
      args.recentArticles &&
      n <= args.recentArticles.length
    ) {
      duplicateOfIndex = n;
    }
  }

  return {
    relevance: clampInt(data.relevance),
    sentiment: String(data.sentiment ?? "neutral").toLowerCase(),
    category: String(data.category ?? "other").toLowerCase(),
    thesisImpact: String(data.thesis_impact ?? "").slice(0, 500),
    novelty: clampInt(data.novelty),
    duplicateOfIndex,
  };
}
