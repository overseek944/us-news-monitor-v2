import { Link, useParams } from "react-router-dom";
import { ExternalLink, TrendingDown, TrendingUp, Minus } from "lucide-react";
import type { Article, Density, Ticker } from "@/lib/types";
import { cn } from "@/lib/utils";
import { compactStamp, formatDateTime, nonEmpty, timeAgo, titleCase } from "@/lib/format";

interface Props {
  article: Article;
  ticker: Ticker;
  sourceLabel: string;
  density?: Density;
  onSourceClick?: (source: string) => void;
}

const SENT_COLORS: Record<string, string> = {
  bullish: "text-[var(--color-bull)] bg-emerald-950/40 ring-emerald-900/50",
  bearish: "text-[var(--color-bear)] bg-rose-950/40 ring-rose-900/50",
  neutral: "text-zinc-400 bg-zinc-900 ring-zinc-800",
};

const SOURCE_STYLE: Record<string, string> = {
  sec_edgar: "text-amber-300 bg-amber-950/40 ring-amber-900/50",
  openinsider: "text-sky-300 bg-sky-950/40 ring-sky-900/50",
  courtlistener: "text-slate-300 bg-slate-800/60 ring-slate-700/50",
  fda_openfda: "text-cyan-300 bg-cyan-950/40 ring-cyan-900/50",
  press_wires: "text-emerald-300 bg-emerald-950/40 ring-emerald-900/50",
  motley_fool: "text-lime-300 bg-lime-950/40 ring-lime-900/50",
  seeking_alpha: "text-orange-300 bg-orange-950/40 ring-orange-900/50",
  quiver_congress: "text-rose-300 bg-rose-950/40 ring-rose-900/50",
  yahoo_finance: "text-violet-300 bg-violet-950/40 ring-violet-900/50",
  google_news: "text-zinc-300 bg-zinc-800/60 ring-zinc-700/50",
  stocktwits: "text-fuchsia-300 bg-fuchsia-950/40 ring-fuchsia-900/50",
  reddit: "text-orange-300 bg-orange-950/40 ring-orange-900/50",
  hackernews: "text-orange-200 bg-amber-950/40 ring-amber-900/50",
};

function sourceStyle(source: string): string {
  if (SOURCE_STYLE[source]) return SOURCE_STYLE[source];
  if (source.startsWith("custom_")) {
    return "text-[var(--color-accent)] bg-zinc-800/60 ring-emerald-900/40";
  }
  return "text-zinc-300 bg-zinc-800/60 ring-zinc-700/50";
}

export default function FeedCard({
  article,
  ticker,
  sourceLabel,
  density = "comfortable",
  onSourceClick,
}: Props) {
  const high = (article.relevance ?? 0) >= 8;
  const sentBadge =
    article.sentiment && SENT_COLORS[article.sentiment]
      ? SENT_COLORS[article.sentiment]
      : "text-zinc-500 bg-zinc-900 ring-zinc-800";
  const sourceBadge = sourceStyle(article.source);

  const SentIcon =
    article.sentiment === "bullish"
      ? TrendingUp
      : article.sentiment === "bearish"
        ? TrendingDown
        : Minus;

  const { slug = "" } = useParams<{ slug: string }>();
  const userBase = slug ? `/u/${slug}` : "";
  const author = nonEmpty(article.author);
  const description = nonEmpty(article.description);
  const thesisImpact = nonEmpty(article.thesisImpact);
  const category = nonEmpty(article.category);
  const sentiment = nonEmpty(article.sentiment);
  const hasRelevance = typeof article.relevance === "number";
  const hasNovelty = typeof article.novelty === "number";
  const ts = article.publishedAt ?? article.ingestedAt;
  const absoluteDate = compactStamp(ts);
  const fullTime = formatDateTime(ts);
  const relativeTime = timeAgo(ts);

  const isCompact = density === "compact";

  return (
    <article
      className={cn(
        "group flex h-full flex-col rounded-md border border-zinc-800 bg-zinc-900/40 transition hover:border-zinc-700",
        high && "border-l-2 border-l-amber-400",
        isCompact ? "px-3 py-2" : "p-3"
      )}
    >
      {/* Header row: clickable ticker → detail page, clickable source → filter, time */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Link
          to={`${userBase}/ticker/${ticker.symbol}`}
          className="rounded px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[var(--color-accent)] ring-1 ring-emerald-900/50 bg-emerald-950/30 transition hover:bg-emerald-950/60 hover:ring-[var(--color-accent)]"
          title={`Open ${ticker.symbol} detail`}
        >
          {ticker.symbol}
        </Link>
        <button
          type="button"
          onClick={() => onSourceClick?.(article.source)}
          className={cn(
            "rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 transition",
            sourceBadge,
            onSourceClick && "cursor-pointer hover:brightness-125"
          )}
          title={onSourceClick ? `Filter feed by ${sourceLabel}` : sourceLabel}
        >
          {sourceLabel}
        </button>
        {category && !isCompact && (
          <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[11px] font-medium text-zinc-400 ring-1 ring-zinc-800">
            {titleCase(category)}
          </span>
        )}
        {sentiment && (
          <span
            className={cn(
              "flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1",
              sentBadge
            )}
          >
            <SentIcon className="size-3" />
            {!isCompact && sentiment}
          </span>
        )}

        <span
          className="ml-auto flex items-baseline gap-1.5 text-[11px] text-zinc-400"
          title={fullTime}
        >
          <span className="font-mono">{absoluteDate}</span>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-500">{relativeTime}</span>
        </span>
      </div>

      {/* Title */}
      <a
        href={article.url}
        target="_blank"
        rel="noopener"
        className={cn(
          "mt-1.5 block font-semibold leading-snug text-zinc-100 hover:text-[var(--color-accent)]",
          isCompact ? "text-[13px]" : "text-[14px]"
        )}
      >
        {article.title}
        <ExternalLink className="ml-1 inline size-3 opacity-50" />
      </a>

      {!isCompact && description && (
        <p className="mt-1 line-clamp-2 text-[12.5px] leading-snug text-zinc-400">{description}</p>
      )}

      {!isCompact && thesisImpact && thesisImpact.toLowerCase() !== "no thesis impact" && (
        <div className="mt-2 rounded border border-emerald-900/40 bg-emerald-950/20 px-2 py-1">
          <div className="text-[9px] font-bold uppercase tracking-[1.5px] text-[var(--color-accent)]">
            Thesis impact
          </div>
          <div className="mt-0.5 text-[12.5px] leading-snug text-zinc-200">{thesisImpact}</div>
        </div>
      )}

      {(hasRelevance || hasNovelty) && (
        <div className="mt-auto pt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[10px] uppercase tracking-wider text-zinc-500">
          {hasRelevance && (
            <div className="flex items-center gap-1.5">
              <span>Rel</span>
              <div className="h-1 w-16 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-gradient-to-r from-[var(--color-accent)] to-sky-400"
                  style={{ width: `${(article.relevance ?? 0) * 10}%` }}
                />
              </div>
              <span className="font-mono text-zinc-300">{article.relevance}</span>
            </div>
          )}
          {hasNovelty && (
            <div className="flex items-center gap-1.5">
              <span>Nov</span>
              <div className="h-1 w-16 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full bg-gradient-to-r from-[var(--color-warn)] to-orange-400"
                  style={{ width: `${(article.novelty ?? 0) * 10}%` }}
                />
              </div>
              <span className="font-mono text-zinc-300">{article.novelty}</span>
            </div>
          )}
          {category && isCompact && (
            <span className="ml-auto rounded bg-zinc-900 px-1.5 py-0 text-[10px] text-zinc-400">
              {titleCase(category)}
            </span>
          )}
        </div>
      )}

      {!isCompact && author && (
        <div className="mt-1 text-[10.5px] text-zinc-500 line-clamp-1">via {author}</div>
      )}
    </article>
  );
}
