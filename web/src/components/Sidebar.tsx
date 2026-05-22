import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BarChart3, X } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatNumber, nonEmpty, timeAgo } from "@/lib/format";
import TickerSearch from "./TickerSearch";

interface Props {
  selectedSymbol: string;
  onSelect: (sym: string) => void;
  isOpen: boolean;
  onClose: () => void;
}

export default function Sidebar({ selectedSymbol, onSelect, isOpen, onClose }: Props) {
  const qc = useQueryClient();
  const { slug = "" } = useParams<{ slug: string }>();
  const userBase = slug ? `/u/${slug}` : "";

  const { data: tickers = [] } = useQuery({
    queryKey: ["tickers"],
    queryFn: api.listTickers,
    refetchInterval: 30_000,
  });

  const remove = useMutation({
    mutationFn: (id: number) => api.removeTicker(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tickers"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
    },
  });

  function pickAndClose(sym: string) {
    onSelect(sym);
    if (window.innerWidth < 768) onClose();
  }

  const totalArticles = tickers.reduce((s, t) => s + (t.articleCount ?? 0), 0);

  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-sm md:hidden"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-zinc-800 bg-zinc-900/95 transition-transform md:relative md:translate-x-0 md:bg-zinc-900/40",
          isOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="border-b border-zinc-800 px-3 py-2">
          <div className="mb-1.5 flex items-baseline justify-between">
            <div className="text-[10px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
              Watchlist
            </div>
            {tickers.length > 0 && (
              <div className="text-[10px] text-zinc-600">
                {tickers.length} {tickers.length === 1 ? "name" : "names"}
              </div>
            )}
          </div>
          <TickerSearch />
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {tickers.length === 0 ? (
            <div className="px-2 py-6 text-center">
              <div className="text-xs text-zinc-400">No tickers yet</div>
              <div className="mt-1 text-[10px] leading-relaxed text-zinc-600">
                Add a US-listed ticker
                <br />
                above to begin.
              </div>
            </div>
          ) : (
            <ul className="space-y-0.5">
              <li>
                <button
                  onClick={() => pickAndClose("")}
                  className={cn(
                    "flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs transition",
                    selectedSymbol === ""
                      ? "bg-zinc-800 text-zinc-100"
                      : "text-zinc-400 hover:bg-zinc-800/50 hover:text-zinc-100"
                  )}
                >
                  <span className="font-mono font-semibold">ALL</span>
                  <span className="text-[10px] text-zinc-500">{formatNumber(totalArticles)}</span>
                </button>
              </li>
              {tickers.map((t) => {
                const name = nonEmpty(t.name);
                const polled = timeAgo(t.lastPolledAt);
                return (
                  <li key={t.id} className="group">
                    <div
                      className={cn(
                        "flex items-center rounded transition",
                        selectedSymbol === t.symbol ? "bg-zinc-800" : "hover:bg-zinc-800/50"
                      )}
                    >
                      <button
                        onClick={() => pickAndClose(t.symbol)}
                        className="flex flex-1 flex-col items-start gap-0 overflow-hidden px-2 py-1 text-left"
                        title={
                          name
                            ? `${t.symbol} — ${name}${t.lastPolledAt ? ` · polled ${polled}` : ""}`
                            : t.symbol
                        }
                      >
                        <span className="font-mono text-xs font-semibold tracking-wide text-zinc-100">
                          {t.symbol}
                        </span>
                        {name && (
                          <span className="line-clamp-1 max-w-[150px] text-[10px] text-zinc-500">
                            {name}
                          </span>
                        )}
                      </button>
                      <span className="mr-1 text-[10px] text-zinc-500">
                        {formatNumber(t.articleCount)}
                      </span>
                      <Link
                        to={`${userBase}/ticker/${t.symbol}`}
                        onClick={onClose}
                        className="mr-0.5 rounded p-0.5 text-zinc-600 opacity-0 transition hover:text-[var(--color-accent)] group-hover:opacity-100"
                        title="Detail page"
                      >
                        <BarChart3 className="size-3" />
                      </Link>
                      <button
                        onClick={() => {
                          if (confirm(`Remove ${t.symbol} from watchlist?`)) {
                            remove.mutate(t.id);
                          }
                        }}
                        className="mr-1 rounded p-0.5 text-zinc-600 opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
                        title="Remove"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="border-t border-zinc-800 px-3 py-2 text-[9px] leading-relaxed text-zinc-500">
          <span className="text-zinc-400">8 sources:</span> SEC · OI · Wires · Yahoo · Google ·
          ST · Reddit · HN
        </div>
      </aside>
    </>
  );
}
