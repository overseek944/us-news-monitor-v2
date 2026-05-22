import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Menu } from "lucide-react";
import Sidebar from "@/components/Sidebar";
import Filters from "@/components/Filters";
import FeedCard from "@/components/FeedCard";
import { FeedSkeleton } from "@/components/Skeleton";
import WelcomeEmpty from "@/components/WelcomeEmpty";
import { api } from "@/lib/api";
import { useSSE } from "@/hooks/useSSE";
import { useDensity } from "@/hooks/useDensity";
import { dayBucketLabel, dayKey, pluralize } from "@/lib/format";
import type { FeedFilters, FeedRow } from "@/lib/types";

export default function Dashboard() {
  const qc = useQueryClient();
  const [selected, setSelected] = useState("");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [density, setDensity] = useDensity();
  const [filters, setFilters] = useState<FeedFilters>({
    minRelevance: 0,
    includeBackfill: false,
    sort: "newest",
    timeRange: "all",
  });

  const effective: FeedFilters = { ...filters, ticker: selected || undefined };

  const { data: feed, isLoading } = useQuery({
    queryKey: ["feed", effective],
    queryFn: () => api.feed(effective),
    refetchInterval: 30_000,
  });

  const { data: labels = {} } = useQuery({
    queryKey: ["source-labels"],
    queryFn: api.sourceLabels,
    staleTime: 60_000,
  });

  const { data: tickers = [] } = useQuery({
    queryKey: ["tickers"],
    queryFn: api.listTickers,
  });

  useSSE({
    "articles.new": () => qc.invalidateQueries({ queryKey: ["feed"] }),
    "article.scored": () => qc.invalidateQueries({ queryKey: ["feed"] }),
    "ticker.added": () => {
      qc.invalidateQueries({ queryKey: ["tickers"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
    },
    "ticker.removed": () => qc.invalidateQueries({ queryKey: ["tickers"] }),
  });

  const items = feed?.items ?? [];
  const noTickers = tickers.length === 0;

  // Group items by calendar day
  const grouped = useMemo(() => groupByDay(items), [items]);

  return (
    <div className="flex h-full overflow-hidden">
      <Sidebar
        selectedSymbol={selected}
        onSelect={setSelected}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
      />

      <section className="flex flex-1 flex-col overflow-hidden">
        {/* Mobile-only top bar with menu + selected ticker */}
        <div className="flex items-center gap-2 border-b border-zinc-800 bg-zinc-900/40 px-3 py-1.5 md:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="rounded border border-zinc-800 bg-zinc-950 p-1 text-zinc-300"
            title="Watchlist"
          >
            <Menu className="size-4" />
          </button>
          <span className="text-xs text-zinc-400">
            {selected ? (
              <span className="font-mono font-semibold text-zinc-100">{selected}</span>
            ) : (
              "All tickers"
            )}
          </span>
        </div>

        <Filters
          filters={filters}
          onChange={setFilters}
          density={density}
          onDensityChange={setDensity}
          resultCount={items.length}
        />

        {/* Mode banner */}
        <div
          className={
            filters.includeBackfill
              ? "border-b border-amber-900/40 bg-amber-950/15 px-3 py-1 text-[11px] text-amber-300 sm:px-4"
              : "border-b border-emerald-900/30 bg-emerald-950/10 px-3 py-1 text-[11px] text-emerald-300 sm:px-4"
          }
        >
          {filters.includeBackfill ? (
            <>● Showing all articles, including pre-add backfill.</>
          ) : (
            <>
              ● <strong>Purist mode</strong> — only articles published <em>after</em> you added each ticker.
            </>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-3 sm:px-4">
          {noTickers ? (
            <WelcomeEmpty onOpenSidebar={() => setSidebarOpen(true)} />
          ) : isLoading ? (
            <FeedSkeleton />
          ) : items.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm text-zinc-300">No articles match these filters.</p>
              <p className="mt-1 text-xs text-zinc-500">
                Try widening the time range or clearing some filters.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {grouped.map((g) => (
                <section key={g.key}>
                  <header className="sticky top-0 z-[5] -mx-3 mb-2 flex items-baseline justify-between border-b border-zinc-800 bg-zinc-950/85 px-3 py-1 backdrop-blur sm:-mx-4 sm:px-4">
                    <h3 className="text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-400">
                      {g.label}
                    </h3>
                    <span className="text-[10px] text-zinc-600">
                      {pluralize(g.items.length, "item")}
                    </span>
                  </header>
                  <ul
                    className={
                      density === "compact"
                        ? "grid gap-1.5 lg:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-4"
                        : "grid gap-2 lg:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-4"
                    }
                  >
                    {g.items.map((row) => (
                      <li key={row.article.id} className="animate-slide-in">
                        <FeedCard
                          article={row.article}
                          ticker={row.ticker}
                          sourceLabel={labels[row.article.source] ?? row.article.source}
                          density={density}
                          onSourceClick={(src) => {
                            setFilters((f) => {
                              const cur = f.sources ?? [];
                              const next = cur.includes(src)
                                ? cur.filter((s) => s !== src)
                                : [...cur, src];
                              return { ...f, sources: next.length ? next : undefined };
                            });
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

interface DayGroup {
  key: string;
  label: string;
  items: FeedRow[];
}

function groupByDay(items: FeedRow[]): DayGroup[] {
  const order: string[] = [];
  const map: Record<string, DayGroup> = {};
  for (const row of items) {
    const ts = row.article.publishedAt ?? row.article.ingestedAt;
    const key = dayKey(ts);
    if (!map[key]) {
      map[key] = { key, label: dayBucketLabel(ts), items: [] };
      order.push(key);
    }
    map[key].items.push(row);
  }
  return order.map((k) => map[k]);
}
