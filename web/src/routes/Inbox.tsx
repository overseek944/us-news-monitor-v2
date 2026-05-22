import { useEffect, useMemo } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  BellOff,
  CheckCheck,
  ExternalLink,
  Inbox as InboxIcon,
  TrendingDown,
  TrendingUp,
  Minus,
  Webhook,
  Monitor,
  Terminal,
} from "lucide-react";
import { api } from "@/lib/api";
import { useSSE } from "@/hooks/useSSE";
import { useInboxLastSeen } from "@/hooks/useInboxLastSeen";
import { cn } from "@/lib/utils";
import {
  compactStamp,
  dayBucketLabel,
  dayKey,
  formatDateTime,
  nonEmpty,
  pluralize,
  timeAgo,
  titleCase,
} from "@/lib/format";
import type { InboxRow } from "@/lib/types";

const SENT_COLOR: Record<string, string> = {
  bullish: "text-[var(--color-bull)]",
  bearish: "text-[var(--color-bear)]",
  neutral: "text-zinc-400",
};

const CHANNEL_ICONS = {
  log: Terminal,
  desktop: Monitor,
  webhook: Webhook,
};

export default function Inbox() {
  const { slug = "" } = useParams<{ slug: string }>();
  const qc = useQueryClient();
  const userBase = slug ? `/u/${slug}` : "";
  const { lastSeen, markSeen } = useInboxLastSeen(slug);

  const { data, isLoading } = useQuery({
    queryKey: ["inbox"],
    queryFn: api.inbox,
    refetchInterval: 15_000,
  });

  // Refresh inbox on any newly-scored article or fired alert
  useSSE({
    "article.scored": () => qc.invalidateQueries({ queryKey: ["inbox"] }),
    "alert.fired": () => qc.invalidateQueries({ queryKey: ["inbox"] }),
  });

  // Mark all as seen when user opens this page
  useEffect(() => {
    const t = setTimeout(() => markSeen(), 1_500);
    return () => clearTimeout(t);
  }, [markSeen]);

  const items = data?.items ?? [];
  const grouped = useMemo(() => groupByDay(items), [items]);
  const unreadCount = useMemo(
    () => items.filter((r) => toMs(r.log.firedAt) > lastSeen).length,
    [items, lastSeen]
  );

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex items-baseline justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <InboxIcon className="size-5 text-[var(--color-accent)]" />
            Inbox
            {unreadCount > 0 && (
              <span className="rounded-full bg-[var(--color-accent)] px-2 py-0.5 font-mono text-[10px] text-zinc-950">
                {unreadCount} new
              </span>
            )}
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Every article that triggered one of your alerts. Updates in real time as alerts fire.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`${userBase}/alerts`}
            className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-300 hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
          >
            Manage alerts →
          </Link>
        </div>
      </div>

      {isLoading ? (
        <p className="py-12 text-center text-sm text-zinc-500">Loading…</p>
      ) : items.length === 0 ? (
        <EmptyState slug={slug} />
      ) : (
        <div className="space-y-4">
          {grouped.map((g) => (
            <section key={g.key}>
              <header className="sticky top-0 z-[5] -mx-3 mb-2 flex items-baseline justify-between border-b border-zinc-800 bg-zinc-950/85 px-3 py-1 backdrop-blur sm:-mx-4 sm:px-4">
                <h3 className="text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-400">
                  {g.label}
                </h3>
                <span className="text-[10px] text-zinc-600">
                  {pluralize(g.items.length, "fire")}
                </span>
              </header>
              <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
                {g.items.map((row) => (
                  <li key={row.log.id} className="animate-slide-in">
                    <FiredCard row={row} userBase={userBase} unread={toMs(row.log.firedAt) > lastSeen} />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function FiredCard({
  row,
  userBase,
  unread,
}: {
  row: InboxRow;
  userBase: string;
  unread: boolean;
}) {
  const { log, alert, article, ticker } = row;
  const sentiment = nonEmpty(article.sentiment);
  const thesisImpact = nonEmpty(article.thesisImpact);
  const SentIcon =
    sentiment === "bullish" ? TrendingUp : sentiment === "bearish" ? TrendingDown : Minus;
  const ChannelIcon = CHANNEL_ICONS[alert.channel as keyof typeof CHANNEL_ICONS] ?? Bell;

  return (
    <article
      className={cn(
        "group flex h-full flex-col rounded-md border bg-zinc-900/40 p-3 transition hover:border-zinc-700",
        unread ? "border-[var(--color-accent)]/40 bg-emerald-950/10" : "border-zinc-800"
      )}
    >
      {/* Header: ticker + alert name + channel + when */}
      <div className="flex flex-wrap items-center gap-1.5">
        {unread && (
          <span className="size-1.5 rounded-full bg-[var(--color-accent)]" title="Unread" />
        )}
        <Link
          to={`${userBase}/ticker/${ticker.symbol}`}
          className="rounded px-1.5 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[var(--color-accent)] ring-1 ring-emerald-900/50 bg-emerald-950/30 transition hover:bg-emerald-950/60"
        >
          {ticker.symbol}
        </Link>
        <span className="flex items-center gap-1 rounded bg-amber-950/30 px-1.5 py-0.5 text-[11px] font-medium text-amber-300 ring-1 ring-amber-900/40">
          <Bell className="size-3" />
          {alert.name}
        </span>
        <span className="flex items-center gap-1 rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-400 ring-1 ring-zinc-800">
          <ChannelIcon className="size-3" />
          {titleCase(alert.channel)}
        </span>
        {sentiment && (
          <span className={cn("flex items-center gap-1 text-[11px]", SENT_COLOR[sentiment])}>
            <SentIcon className="size-3" />
            {sentiment}
          </span>
        )}
        <span
          className="ml-auto flex items-baseline gap-1.5 text-[11px] text-zinc-400"
          title={formatDateTime(log.firedAt)}
        >
          <span className="font-mono">{compactStamp(log.firedAt)}</span>
          <span className="text-zinc-600">·</span>
          <span className="text-zinc-500">{timeAgo(log.firedAt)}</span>
        </span>
      </div>

      {/* Article title */}
      <a
        href={article.url}
        target="_blank"
        rel="noopener"
        className="mt-1.5 block text-[14px] font-semibold leading-snug text-zinc-100 hover:text-[var(--color-accent)]"
      >
        {article.title}
        <ExternalLink className="ml-1 inline size-3 opacity-50" />
      </a>

      {/* Thesis impact prominent — that's the whole reason this fired */}
      {thesisImpact && thesisImpact.toLowerCase() !== "no thesis impact" && (
        <div className="mt-2 rounded border border-emerald-900/40 bg-emerald-950/20 px-2 py-1">
          <div className="text-[9px] font-bold uppercase tracking-[1.5px] text-[var(--color-accent)]">
            Thesis impact (why this fired)
          </div>
          <div className="mt-0.5 text-[12.5px] leading-snug text-zinc-200">{thesisImpact}</div>
        </div>
      )}

      {/* Score line: relevance, novelty */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] uppercase tracking-wider text-zinc-500">
        {typeof article.relevance === "number" && (
          <div className="flex items-center gap-1.5">
            <span>Rel</span>
            <div className="h-1 w-16 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-[var(--color-accent)] to-sky-400"
                style={{ width: `${article.relevance * 10}%` }}
              />
            </div>
            <span className="font-mono text-zinc-300">{article.relevance}</span>
          </div>
        )}
        {typeof article.novelty === "number" && (
          <div className="flex items-center gap-1.5">
            <span>Nov</span>
            <div className="h-1 w-16 overflow-hidden rounded-full bg-zinc-800">
              <div
                className="h-full bg-gradient-to-r from-[var(--color-warn)] to-orange-400"
                style={{ width: `${article.novelty * 10}%` }}
              />
            </div>
            <span className="font-mono text-zinc-300">{article.novelty}</span>
          </div>
        )}
        {!log.success && (
          <span className="ml-auto rounded bg-rose-950/40 px-1.5 py-0 text-[10px] text-rose-300 ring-1 ring-rose-900/40">
            delivery failed
          </span>
        )}
      </div>
    </article>
  );
}

function EmptyState({ slug }: { slug: string }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <BellOff className="mx-auto size-10 text-zinc-700" />
      <h3 className="mt-3 text-sm font-medium text-zinc-200">No alerts have fired yet</h3>
      <p className="mt-1 text-xs text-zinc-500">
        Create an alert at{" "}
        <Link to={`/u/${slug}/alerts`} className="text-[var(--color-accent)] underline-offset-2 hover:underline">
          /alerts
        </Link>{" "}
        (e.g. "fire when relevance ≥ 8 for any of my tickers, channel = log"). When a matching
        article is scored, it'll appear here with the article body + thesis-impact reasoning.
      </p>
      <p className="mt-3 inline-flex items-center gap-1 text-[11px] text-zinc-600">
        <CheckCheck className="size-3" />
        Inbox updates in real-time via SSE — no refresh needed.
      </p>
    </div>
  );
}

interface DayGroup {
  key: string;
  label: string;
  items: InboxRow[];
}

function groupByDay(items: InboxRow[]): DayGroup[] {
  const order: string[] = [];
  const map: Record<string, DayGroup> = {};
  for (const row of items) {
    const ts = row.log.firedAt;
    const key = dayKey(ts);
    if (!map[key]) {
      map[key] = { key, label: dayBucketLabel(ts), items: [] };
      order.push(key);
    }
    map[key].items.push(row);
  }
  return order.map((k) => map[k]);
}

function toMs(v: number | string | null | undefined): number {
  if (v === null || v === undefined) return 0;
  if (typeof v === "number") return v;
  const parsed = Date.parse(v);
  return Number.isFinite(parsed) ? parsed : 0;
}
