import { useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Clock, Search as SearchIcon, X } from "lucide-react";
import { api } from "@/lib/api";
import FeedCard from "@/components/FeedCard";
import { FeedSkeleton } from "@/components/Skeleton";
import { pluralize } from "@/lib/format";
import { useRecentSearches } from "@/hooks/useRecentSearches";
import { useDensity } from "@/hooks/useDensity";

const EXAMPLE_QUERIES = [
  "earnings",
  "guidance",
  "insider sale",
  "8-K",
  "antitrust",
  "Jensen Huang",
];

export default function Search() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const q = (params.get("q") ?? "").trim();
  const { recents, record, remove, clear } = useRecentSearches();
  const [density] = useDensity();

  useEffect(() => {
    if (q) record(q);
  }, [q, record]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["search", q],
    queryFn: () => api.search(q),
    enabled: !!q,
  });

  const { data: labels = {} } = useQuery({
    queryKey: ["source-labels"],
    queryFn: api.sourceLabels,
    staleTime: 60_000,
  });

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mb-5 flex items-center gap-3 text-zinc-300">
        <SearchIcon className="size-5 text-zinc-500" />
        {q ? (
          <h2 className="text-lg font-medium">
            Results for <span className="font-mono text-[var(--color-accent)]">"{q}"</span>
          </h2>
        ) : (
          <h2 className="text-lg font-medium text-zinc-500">Search articles</h2>
        )}
        {data && q && (
          <span className="ml-auto text-xs text-zinc-500">
            {pluralize(data.items.length, "result")}
          </span>
        )}
      </div>

      {!q ? (
        <div className="space-y-5">
          <p className="text-sm text-zinc-400">
            Full-text search across article titles, descriptions, and AI thesis-impact summaries.
            Type a query in the search bar (or press{" "}
            <kbd className="rounded border border-zinc-800 bg-zinc-900 px-1.5 text-[10px] font-mono text-zinc-400">
              /
            </kbd>{" "}
            anywhere). Powered by SQLite FTS5.
          </p>

          {recents.length > 0 && (
            <div>
              <div className="mb-2 flex items-baseline justify-between">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  <Clock className="size-3" />
                  Recent
                </div>
                <button
                  onClick={clear}
                  className="text-[10px] text-zinc-500 hover:text-rose-400"
                >
                  Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recents.map((r) => (
                  <div
                    key={r}
                    className="group inline-flex items-center gap-1 overflow-hidden rounded border border-zinc-800 bg-zinc-900"
                  >
                    <button
                      onClick={() => nav(`/search?q=${encodeURIComponent(r)}`)}
                      className="px-2.5 py-1 text-xs text-zinc-300 hover:text-[var(--color-accent)]"
                    >
                      {r}
                    </button>
                    <button
                      onClick={() => remove(r)}
                      className="px-1.5 py-1 text-zinc-600 hover:text-rose-400"
                      title="Remove"
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Try
            </div>
            <div className="flex flex-wrap gap-2">
              {EXAMPLE_QUERIES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => nav(`/search?q=${encodeURIComponent(ex)}`)}
                  className="rounded border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-300 hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : isLoading ? (
        <FeedSkeleton />
      ) : error ? (
        <p className="text-sm text-rose-400">{(error as Error).message}</p>
      ) : !data || data.items.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-sm text-zinc-300">No matches for "{q}"</p>
          <p className="mt-1 text-xs text-zinc-500">
            Try a broader term, a ticker symbol, or one of the suggestions on the empty page.
          </p>
        </div>
      ) : (
        <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3 3xl:grid-cols-4">
          {data.items.map((row) => (
            <li key={row.article.id}>
              <FeedCard
                article={row.article}
                ticker={row.ticker}
                sourceLabel={labels[row.article.source] ?? row.article.source}
                density={density}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
