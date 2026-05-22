/**
 * Display formatters. All accept nullish input and return a safe placeholder ("—")
 * rather than ever surfacing "null", "undefined", "NaN", or "Invalid Date" to users.
 */

const DASH = "—";

type DateInput = number | string | Date | null | undefined;

/**
 * Normalize any incoming timestamp to a numeric ms value.
 * Accepts:
 *   - number (treated as ms; assumes seconds if < 1e12)
 *   - ISO 8601 string ("2026-05-20T14:32:00.000Z")
 *   - numeric string ("1716123456789")
 *   - Date instance
 * Returns null when not a valid date.
 *
 * IMPORTANT: the API serializes Drizzle timestamp_ms columns through JSON,
 * which converts them to ISO strings, NOT numbers. This helper transparently
 * handles both shapes so every formatter Just Works regardless of source.
 */
function toMs(v: DateInput): number | null {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) {
    const t = v.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof v === "number") {
    if (!Number.isFinite(v) || v <= 0) return null;
    // If looks like seconds (10-digit), promote to ms.
    return v < 1e12 ? v * 1000 : v;
  }
  if (typeof v === "string") {
    const trimmed = v.trim();
    if (!trimmed) return null;
    // Try ISO parse first
    const iso = Date.parse(trimmed);
    if (Number.isFinite(iso) && iso > 0) return iso;
    // Fall back to numeric string
    const n = Number(trimmed);
    if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
    return null;
  }
  return null;
}

/** Relative time: "12s ago", "5m ago", "3h ago", "2d ago", or em-dash. */
export function timeAgo(ts: DateInput): string {
  const ms = toMs(ts);
  if (ms === null) return DASH;
  const delta = Math.max(0, Date.now() - ms);
  const secs = Math.round(delta / 1000);
  if (secs < 5) return "just now";
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

/** "May 21, 2026" or em-dash. */
export function formatDate(ts: DateInput): string {
  const ms = toMs(ts);
  if (ms === null) return DASH;
  return new Date(ms).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** "May 21, 12:30 PM" or em-dash. */
export function formatDateTime(ts: DateInput): string {
  const ms = toMs(ts);
  if (ms === null) return DASH;
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "May 21" — short axis label for charts. Accepts ISO/number/Date. */
export function formatDayShort(input: DateInput): string {
  if (input === null || input === undefined || input === "") return "";
  // For chart axes the input may be a YYYY-MM-DD bucket key — try direct Date first.
  if (typeof input === "string") {
    const d = new Date(input);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    }
  }
  const ms = toMs(input);
  if (ms === null) return String(input);
  return new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** 1234 → "1,234"; nullish → "0". */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "0";
  return n.toLocaleString("en-US");
}

/** Title Case a token: "earnings" → "Earnings", "press_wires" → "Press Wires". */
export function titleCase(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/_/g, " ")
    .split(" ")
    .map((w) => (w.length === 0 ? "" : w[0]!.toUpperCase() + w.slice(1).toLowerCase()))
    .join(" ");
}

/** Pluralize with proper number formatting. "1 item", "12 items", "1,234 items". */
export function pluralize(n: number | null | undefined, singular: string, plural?: string): string {
  const safe = n ?? 0;
  const word = safe === 1 ? singular : plural ?? `${singular}s`;
  return `${formatNumber(safe)} ${word}`;
}

/** Return string or DASH for empty/null/undefined. */
export function safe(value: string | number | null | undefined, fallback = DASH): string {
  if (value === null || value === undefined) return fallback;
  const s = String(value).trim();
  return s.length === 0 ? fallback : s;
}

/** Returns null if value is empty/null/undefined; useful for conditional rendering. */
export function nonEmpty(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const s = String(value).trim();
  return s.length === 0 ? null : s;
}

/** Compact absolute timestamp: "Aug 21 · 14:32" or "2024 · Aug 21" for old. */
export function compactStamp(ts: DateInput): string {
  const ms = toMs(ts);
  if (ms === null) return DASH;
  const d = new Date(ms);
  const now = new Date();
  const sameYear = d.getFullYear() === now.getFullYear();
  const date = d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = d.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: false });
  return sameYear ? `${date} · ${time}` : `${d.getFullYear()} · ${date}`;
}

/** Day bucket label for grouping articles: "Today", "Yesterday", "Monday", "Aug 14". */
export function dayBucketLabel(ts: DateInput): string {
  const ms = toMs(ts);
  if (ms === null) return "Earlier";
  const d = new Date(ms);
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const dStart = new Date(d);
  dStart.setHours(0, 0, 0, 0);
  const diffDays = Math.round((start.getTime() - dStart.getTime()) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString("en-US", { weekday: "long" });
  }
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return sameYear
    ? d.toLocaleDateString("en-US", { month: "long", day: "numeric" })
    : d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

/** Returns a stable key for the same calendar day (YYYY-MM-DD). */
export function dayKey(ts: DateInput): string {
  const ms = toMs(ts);
  if (ms === null) return "earlier";
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
