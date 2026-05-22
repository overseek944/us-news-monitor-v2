import { CourtListenerSource } from "./courtlistener.js";
import { FdaSource } from "./fda.js";
import { GoogleNewsSource } from "./google-news.js";
import { HackerNewsSource } from "./hackernews.js";
import { MotleyFoolSource } from "./motley-fool.js";
import { OpenInsiderSource } from "./openinsider.js";
import { PressWiresSource } from "./press-wires.js";
import { QuiverCongressSource } from "./quiver-congress.js";
import { RedditSource } from "./reddit.js";
import { SecEdgarSource } from "./sec-edgar.js";
import { SeekingAlphaSource } from "./seeking-alpha.js";
import { StocktwitsSource } from "./stocktwits.js";
import { YahooFinanceSource } from "./yahoo-finance.js";
import type { Source } from "./base.js";

export function allSources(): Source[] {
  return [
    // Official / regulatory — highest signal
    new SecEdgarSource(),
    new OpenInsiderSource(),
    new CourtListenerSource(),
    new FdaSource(),

    // Press wires + headlines
    new PressWiresSource(),
    new YahooFinanceSource(),
    new GoogleNewsSource(),

    // Analyst + research
    new MotleyFoolSource(),
    new SeekingAlphaSource(),

    // Alt-data
    new QuiverCongressSource(),

    // Sentiment / social
    new StocktwitsSource(),
    new RedditSource(),
    new HackerNewsSource(),
  ];
}

export const SOURCE_LABELS: Record<string, string> = {
  sec_edgar: "SEC EDGAR",
  openinsider: "OpenInsider · Form 4",
  courtlistener: "Court Filings",
  fda_openfda: "FDA Approvals",
  press_wires: "Press Wires",
  motley_fool: "Motley Fool · Transcripts",
  seeking_alpha: "Seeking Alpha",
  quiver_congress: "Congress Trades",
  yahoo_finance: "Yahoo Finance",
  google_news: "Google News",
  stocktwits: "Stocktwits",
  reddit: "Reddit",
  hackernews: "Hacker News",
};

export const SOURCE_DESCRIPTIONS: Record<string, string> = {
  sec_edgar: "Official SEC filings (8-K, 10-K/Q, Form 4, 13D/G). Hard signal.",
  openinsider: "Insider buys/sells parsed from Form 4. Whalewisdom-tier signal, free.",
  courtlistener:
    "Federal court dockets (open-source PACER mirror). Litigation, antitrust, IP, securities cases.",
  fda_openfda:
    "FDA drug application status changes by sponsor. Binary catalysts for biotech tickers.",
  press_wires: "BusinessWire / GlobeNewswire / PRNewswire — primary corporate disclosures.",
  motley_fool: "Earnings call transcripts + Fool articles surfaced via Google indexing.",
  seeking_alpha: "Per-ticker news + analyst commentary. Browser-rendered (JS-heavy site).",
  quiver_congress:
    "US Congress members' stock trades (STOCK Act disclosures). Browser-scraped from Quiver Quant.",
  yahoo_finance: "Per-ticker headlines from Yahoo Finance.",
  google_news: "Broad web coverage filtered to the company.",
  stocktwits: "Tagged Bullish/Bearish sentiment buzz from retail traders.",
  reddit: "r/stocks + r/investing + r/wallstreetbets + r/SecurityAnalysis + r/ValueInvesting.",
  hackernews: "Tech buzz — software/AI/semi/consumer-tech names.",
};
