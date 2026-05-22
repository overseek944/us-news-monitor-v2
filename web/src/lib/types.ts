export interface Ticker {
  id: number;
  symbol: string;
  name: string | null;
  cik: string | null;
  addedAt: number;
  lastPolledAt: number | null;
  articleCount?: number;
}

export interface TickerSearchHit {
  symbol: string;
  name: string;
  cik: string;
  alreadyAdded: boolean;
}

export interface Article {
  id: number;
  tickerId: number;
  source: string;
  externalId: string;
  title: string;
  url: string;
  description: string | null;
  author: string | null;
  publishedAt: number | null;
  ingestedAt: number;
  relevance: number | null;
  sentiment: string | null;
  category: string | null;
  thesisImpact: string | null;
  novelty: number | null;
  scoredAt: number | null;
}

export interface FeedRow {
  article: Article;
  ticker: Ticker;
}

export interface FeedResponse {
  items: FeedRow[];
  includeBackfill: boolean;
}

export interface SearchResponse {
  items: FeedRow[];
  query: string;
}

export interface Stats {
  tickers: number;
  articles: number;
  scored: number;
  aiEnabled: boolean;
  pollInterval: number;
}

export interface BuiltinSource {
  name: string;
  label: string;
  description: string;
  enabled: boolean;
  count?: number;
}

export interface CategoryStat {
  category: string;
  n: number;
}

export type SortOrder = "newest" | "relevance" | "novelty" | "oldest";
export type Density = "compact" | "comfortable";
export type TimeRange = "all" | "1h" | "24h" | "7d" | "30d";

export type CustomSourceKind = "rss" | "imap" | "nitter" | "substack_paid";

export interface CustomSource {
  id: number;
  name: string;
  kind: CustomSourceKind;
  configJson: string;
  enabled: boolean;
  tickerScope: string;
  lastPolledAt: number | null;
  createdAt: number;
}

export interface AuthStatus {
  substack: boolean;
}

export type UserRole = "admin" | "user";

export interface User {
  id: number;
  slug: string;
  name: string;
  email: string | null;
  role: UserRole;
  createdAt: number | string;
  tickerCount?: number;
  alertCount?: number;
  customSourceCount?: number;
}

export interface StarterPack {
  id: string;
  label: string;
  icon: string;
  symbols: string[];
}

export interface TickerDetail {
  ticker: Ticker;
  trend: Array<{ day: string; bullish: number; bearish: number; neutral: number; total: number }>;
  sourceBreakdown: Array<{ source: string; n: number }>;
  categoryBreakdown: Array<{ category: string | null; n: number }>;
  timeline: Article[];
  top: Article[];
}

export interface Alert {
  id: number;
  name: string;
  enabled: boolean;
  tickerScope: string;
  minRelevance: number;
  sentimentFilter: string | null;
  channel: "log" | "desktop" | "webhook";
  channelConfig: string;
  createdAt: number;
}

export interface AlertLog {
  id: number;
  alertId: number;
  articleId: number;
  firedAt: number;
  success: boolean;
  error: string | null;
}

export interface InboxRow {
  log: AlertLog;
  alert: Alert;
  article: Article;
  ticker: Ticker;
}

export interface InboxResponse {
  items: InboxRow[];
}

export interface FeedFilters {
  ticker?: string;
  tickers?: string[];
  source?: string;
  sources?: string[];
  categories?: string[];
  minRelevance?: number;
  sentiment?: string;
  timeRange?: TimeRange;
  sort?: SortOrder;
  includeBackfill?: boolean;
}
