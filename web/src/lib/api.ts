import type {
  Alert,
  AlertLog,
  AuthStatus,
  BuiltinSource,
  CategoryStat,
  CustomSource,
  FeedFilters,
  FeedResponse,
  SearchResponse,
  StarterPack,
  Stats,
  Ticker,
  TickerDetail,
  TickerSearchHit,
  User,
} from "./types";

const TIME_RANGE_MS: Record<string, number> = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
  "30d": 30 * 24 * 60 * 60 * 1000,
};

const STORAGE_KEY = "usnm.currentUserId";

export function getCurrentUserId(): number | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  const n = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function setCurrentUserId(id: number | null): void {
  if (typeof window === "undefined") return;
  if (id === null) window.localStorage.removeItem(STORAGE_KEY);
  else window.localStorage.setItem(STORAGE_KEY, String(id));
}

async function http<T>(url: string, init?: RequestInit): Promise<T> {
  const uid = getCurrentUserId();
  const r = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(uid !== null ? { "X-User-Id": String(uid) } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!r.ok) {
    const body = await r.text();
    throw new Error(body || `${r.status} ${r.statusText}`);
  }
  return r.json() as Promise<T>;
}

export const api = {
  // Users
  listUsers: () => http<User[]>("/api/users"),
  me: () => http<{ user: User | null }>("/api/users/me"),
  userBySlug: (slug: string) => http<User>(`/api/users/by-slug/${encodeURIComponent(slug)}`),
  createUser: (data: { name: string; email?: string; role?: "admin" | "user" }) =>
    http<User>("/api/users", { method: "POST", body: JSON.stringify(data) }),
  updateUser: (id: number, data: { name?: string; email?: string; role?: "admin" | "user" }) =>
    http<{ ok: true }>(`/api/users/${id}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteUser: (id: number) =>
    http<{ ok: true }>(`/api/users/${id}`, { method: "DELETE" }),
  starterPacks: () => http<StarterPack[]>("/api/users/starter-packs"),

  listTickers: () => http<Ticker[]>("/api/tickers"),
  addTickersBulk: (symbols: string[]) =>
    http<{ added: string[]; skipped: string[] }>("/api/tickers/bulk", {
      method: "POST",
      body: JSON.stringify({ symbols }),
    }),
  searchTickers: (q: string) =>
    http<TickerSearchHit[]>(`/api/tickers/search?q=${encodeURIComponent(q)}`),
  addTicker: (symbol: string) =>
    http<Ticker>("/api/tickers", { method: "POST", body: JSON.stringify({ symbol }) }),
  removeTicker: (id: number) =>
    http<{ ok: true }>(`/api/tickers/${id}`, { method: "DELETE" }),
  tickerDetail: (symbol: string) => http<TickerDetail>(`/api/ticker/${symbol}`),

  feed: (filters: FeedFilters = {}) => {
    const p = new URLSearchParams();
    if (filters.ticker) p.set("ticker", filters.ticker);
    if (filters.tickers?.length) p.set("tickers", filters.tickers.join(","));
    if (filters.source) p.set("source", filters.source);
    if (filters.sources?.length) p.set("sources", filters.sources.join(","));
    if (filters.categories?.length) p.set("categories", filters.categories.join(","));
    if (filters.minRelevance) p.set("min_relevance", String(filters.minRelevance));
    if (filters.sentiment) p.set("sentiment", filters.sentiment);
    if (filters.sort && filters.sort !== "newest") p.set("sort", filters.sort);
    if (filters.timeRange && filters.timeRange !== "all" && TIME_RANGE_MS[filters.timeRange]) {
      p.set("since_ms", String(Date.now() - TIME_RANGE_MS[filters.timeRange]!));
    }
    if (filters.includeBackfill) p.set("include_backfill", "1");
    return http<FeedResponse>(`/api/feed?${p.toString()}`);
  },

  feedCategories: () => http<CategoryStat[]>("/api/feed/categories"),

  search: (q: string) =>
    http<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`),

  stats: () => http<Stats>("/api/stats"),
  pollNow: () => http<{ queued: true }>("/api/poll", { method: "POST" }),
  builtinSources: () => http<BuiltinSource[]>("/api/sources/builtin"),
  sourceLabels: () => http<Record<string, string>>("/api/sources/labels"),

  // Custom sources
  customSources: () => http<CustomSource[]>("/api/sources/custom"),
  addRssSource: (data: { name: string; urlTemplate: string; tickerScope: string }) =>
    http<CustomSource>("/api/sources/rss", { method: "POST", body: JSON.stringify(data) }),
  addImapSource: (data: {
    name: string;
    host: string;
    port: number;
    username: string;
    password: string;
    folder?: string;
    tickerScope?: string;
  }) =>
    http<CustomSource>("/api/sources/imap", { method: "POST", body: JSON.stringify(data) }),
  addNitterSource: (data: {
    name: string;
    handle: string;
    instance?: string;
    tickerScope?: string;
  }) =>
    http<CustomSource>("/api/sources/nitter", { method: "POST", body: JSON.stringify(data) }),
  addSubstackPaidSource: (data: {
    name: string;
    pubUrl: string;
    tickerScope?: string;
  }) =>
    http<CustomSource>("/api/sources/substack-paid", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  authStatus: () => http<AuthStatus>("/api/sources/auth-status"),
  toggleCustomSource: (id: number) =>
    http<{ ok: true; enabled: boolean }>(`/api/sources/${id}/toggle`, { method: "POST" }),
  deleteCustomSource: (id: number) =>
    http<{ ok: true }>(`/api/sources/${id}`, { method: "DELETE" }),

  // Alerts
  listAlerts: () => http<Alert[]>("/api/alerts"),
  inbox: () =>
    http<import("./types").InboxResponse>("/api/alerts/log"),
  addAlert: (data: {
    name: string;
    tickerScope?: string;
    minRelevance?: number;
    sentimentFilter?: string | null;
    channel: "log" | "desktop" | "webhook";
    webhookUrl?: string;
  }) => http<Alert>("/api/alerts", { method: "POST", body: JSON.stringify(data) }),
  toggleAlert: (id: number) =>
    http<{ ok: true; enabled: boolean }>(`/api/alerts/${id}/toggle`, { method: "POST" }),
  deleteAlert: (id: number) => http<{ ok: true }>(`/api/alerts/${id}`, { method: "DELETE" }),
  alertLog: (id: number) => http<AlertLog[]>(`/api/alerts/${id}/log`),
};
