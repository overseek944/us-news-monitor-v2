export interface NewsItem {
  source: string;
  externalId: string;
  title: string;
  url: string;
  description?: string | null;
  author?: string | null;
  publishedAt?: Date | null;
  extra?: Record<string, unknown>;
}

export interface Source {
  readonly name: string;
  readonly enabled: boolean;
  fetch(symbol: string, companyName: string | null, cik: string | null): Promise<NewsItem[]>;
}
