import { useParams, Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  CartesianGrid,
  BarChart,
  Bar,
} from "recharts";
import { ArrowLeft, Star, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import FeedCard from "@/components/FeedCard";
import {
  formatDate,
  formatDayShort,
  formatNumber,
  nonEmpty,
  pluralize,
  timeAgo,
  titleCase,
} from "@/lib/format";
import { useDensity } from "@/hooks/useDensity";

const SENT_PALETTE = {
  bullish: "#34d399",
  bearish: "#f87171",
  neutral: "#94a3b8",
};
const SOURCE_PALETTE = [
  "#facc15",
  "#7dd3fc",
  "#86efac",
  "#c4b5fd",
  "#fda4af",
  "#fcd34d",
  "#a3e635",
  "#e9d5ff",
];

export default function TickerDetail() {
  const { symbol = "", slug = "" } = useParams<{ symbol: string; slug: string }>();
  const userBase = slug ? `/u/${slug}` : "";
  const qc = useQueryClient();
  const [density] = useDensity();

  const { data, isLoading, error } = useQuery({
    queryKey: ["ticker-detail", symbol.toUpperCase()],
    queryFn: () => api.tickerDetail(symbol),
    enabled: !!symbol,
    refetchInterval: 30_000,
  });

  const { data: labels = {} } = useQuery({
    queryKey: ["source-labels"],
    queryFn: api.sourceLabels,
    staleTime: 60_000,
  });

  const { data: watchlist = [] } = useQuery({
    queryKey: ["tickers"],
    queryFn: api.listTickers,
  });

  const inWatchlist = watchlist.find((t) => t.symbol === symbol.toUpperCase());

  const addMut = useMutation({
    mutationFn: (sym: string) => api.addTicker(sym),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tickers"] }),
  });
  const removeMut = useMutation({
    mutationFn: (id: number) => api.removeTicker(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tickers"] }),
  });

  if (isLoading) {
    return (
      <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
        <div className="mb-6 h-8 w-48 animate-pulse rounded bg-zinc-800/60" />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <div className="h-64 animate-pulse rounded-lg bg-zinc-900/40 md:col-span-2" />
          <div className="h-64 animate-pulse rounded-lg bg-zinc-900/40" />
        </div>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="p-12 text-center text-sm text-zinc-500">
        Ticker not in watchlist.{" "}
        <Link to={userBase || "/admin"} className="text-[var(--color-accent)] underline">
          Back to feed
        </Link>
      </div>
    );
  }

  const { ticker } = data;
  const name = nonEmpty(ticker.name);
  const cik = nonEmpty(ticker.cik);
  const lastPolled = timeAgo(ticker.lastPolledAt);

  const totalArticles = data.sourceBreakdown.reduce((s, b) => s + (b.n ?? 0), 0) || 0;

  // Compute sentiment totals from trend
  const sentTotals = data.trend.reduce(
    (acc, d) => {
      acc.bullish += d.bullish ?? 0;
      acc.bearish += d.bearish ?? 0;
      acc.neutral += d.neutral ?? 0;
      return acc;
    },
    { bullish: 0, bearish: 0, neutral: 0 }
  );
  const scoredTotal = sentTotals.bullish + sentTotals.bearish + sentTotals.neutral;
  const bullPct = scoredTotal ? Math.round((sentTotals.bullish / scoredTotal) * 100) : 0;
  const bearPct = scoredTotal ? Math.round((sentTotals.bearish / scoredTotal) * 100) : 0;

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <Link
        to={userBase || "/admin"}
        className="mb-3 inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-zinc-200"
      >
        <ArrowLeft className="size-3" /> Back to feed
      </Link>

      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-baseline gap-3">
          <h1 className="font-mono text-3xl font-bold tracking-wide text-zinc-100">
            {ticker.symbol}
          </h1>
          {name && <span className="text-sm text-zinc-400">{name}</span>}
        </div>
        <div className="flex items-center gap-2">
          {inWatchlist ? (
            <button
              onClick={() => {
                if (confirm(`Remove ${ticker.symbol} from watchlist?`)) removeMut.mutate(inWatchlist.id);
              }}
              className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 hover:border-rose-900 hover:text-rose-400"
            >
              <Trash2 className="size-3" /> Remove from watchlist
            </button>
          ) : (
            <button
              onClick={() => addMut.mutate(ticker.symbol)}
              disabled={addMut.isPending}
              className="flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-2.5 py-1 text-xs font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
            >
              <Star className="size-3" /> Add to watchlist
            </button>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div className="mb-4 grid grid-cols-2 gap-2 md:grid-cols-4 lg:grid-cols-6">
        <Stat label="Total items" value={formatNumber(totalArticles)} />
        <Stat label="Scored" value={formatNumber(scoredTotal)} />
        <Stat
          label="Bullish"
          value={`${formatNumber(sentTotals.bullish)} · ${bullPct}%`}
          tone="bull"
        />
        <Stat
          label="Bearish"
          value={`${formatNumber(sentTotals.bearish)} · ${bearPct}%`}
          tone="bear"
        />
        <Stat label="Sources" value={String(data.sourceBreakdown.length)} />
        <Stat label="Last polled" value={ticker.lastPolledAt ? lastPolled : "—"} small />
      </div>

      {/* Meta line */}
      <div className="mb-4 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
        <span>Added {formatDate(ticker.addedAt)}</span>
        {cik && <span>· CIK {cik}</span>}
        <span>· {pluralize(totalArticles, "item")} ingested</span>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Panel title="Daily sentiment · last 30d" className="md:col-span-2">
          {data.trend.length === 0 ? (
            <Empty>No scored articles yet.</Empty>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.trend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                  <XAxis
                    dataKey="day"
                    stroke="#71717a"
                    fontSize={11}
                    tickLine={false}
                    tickFormatter={formatDayShort}
                  />
                  <YAxis stroke="#71717a" fontSize={11} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    labelFormatter={formatDayShort}
                    contentStyle={{
                      background: "#18181b",
                      border: "1px solid #3f3f46",
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    type="monotone"
                    dataKey="bullish"
                    stackId="1"
                    stroke={SENT_PALETTE.bullish}
                    fill={SENT_PALETTE.bullish}
                    fillOpacity={0.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="neutral"
                    stackId="1"
                    stroke={SENT_PALETTE.neutral}
                    fill={SENT_PALETTE.neutral}
                    fillOpacity={0.5}
                  />
                  <Area
                    type="monotone"
                    dataKey="bearish"
                    stackId="1"
                    stroke={SENT_PALETTE.bearish}
                    fill={SENT_PALETTE.bearish}
                    fillOpacity={0.5}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>

        <Panel title="Source breakdown">
          {data.sourceBreakdown.length === 0 ? (
            <Empty>No items yet.</Empty>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.sourceBreakdown.map((s) => ({
                      name: labels[s.source] ?? s.source,
                      value: s.n,
                    }))}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={40}
                    outerRadius={70}
                    paddingAngle={2}
                  >
                    {data.sourceBreakdown.map((_, i) => (
                      <Cell key={i} fill={SOURCE_PALETTE[i % SOURCE_PALETTE.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(v: number) => formatNumber(v)}
                    contentStyle={{
                      background: "#18181b",
                      border: "1px solid #3f3f46",
                      borderRadius: 6,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Category breakdown · scored articles" className="mt-3">
        {data.categoryBreakdown.length === 0 ? (
          <Empty>No scored articles yet — categories appear after AI scoring runs.</Empty>
        ) : (
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data.categoryBreakdown
                  .filter((c) => c.category)
                  .map((c) => ({ category: titleCase(c.category!), n: c.n }))}
                layout="vertical"
                margin={{ left: 60 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
                <XAxis type="number" stroke="#71717a" fontSize={11} tickLine={false} allowDecimals={false} />
                <YAxis dataKey="category" type="category" stroke="#71717a" fontSize={11} tickLine={false} width={60} />
                <Tooltip
                  contentStyle={{
                    background: "#18181b",
                    border: "1px solid #3f3f46",
                    borderRadius: 6,
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="n" fill="#7dd3fc" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </Panel>

      <Panel title="High-relevance timeline · ≥ 6, last 30d" className="mt-3">
        {data.timeline.length === 0 ? (
          <Empty>No high-relevance items in the last 30 days.</Empty>
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-4">
            {data.timeline.map((a) => (
              <li key={a.id}>
                <FeedCard
                  article={a}
                  ticker={ticker}
                  sourceLabel={labels[a.source] ?? a.source}
                  density={density}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Top stories by relevance" className="mt-3">
        {data.top.length === 0 ? (
          <Empty>No scored stories yet.</Empty>
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-4">
            {data.top.map((a) => (
              <li key={a.id}>
                <FeedCard
                  article={a}
                  ticker={ticker}
                  sourceLabel={labels[a.source] ?? a.source}
                  density={density}
                />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Panel({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 ${className}`}>
      <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="py-6 text-center text-xs text-zinc-500">{children}</div>;
}

function Stat({
  label,
  value,
  tone,
  small,
}: {
  label: string;
  value: string;
  tone?: "bull" | "bear";
  small?: boolean;
}) {
  return (
    <div className="rounded-md border border-zinc-800 bg-zinc-900/40 px-3 py-2">
      <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-500">{label}</div>
      <div
        className={`mt-0.5 font-mono ${small ? "text-xs" : "text-base"} font-semibold ${
          tone === "bull"
            ? "text-[var(--color-bull)]"
            : tone === "bear"
              ? "text-[var(--color-bear)]"
              : "text-zinc-100"
        }`}
      >
        {value}
      </div>
    </div>
  );
}
