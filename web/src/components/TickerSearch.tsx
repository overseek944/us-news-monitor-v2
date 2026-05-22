import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Plus, Search } from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useDebounce } from "@/hooks/useDebounce";

const MIN_QUERY_LEN = 1;

export default function TickerSearch() {
  const qc = useQueryClient();
  const [query, setQuery] = useState("");
  const debounced = useDebounce(query.trim(), 150);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const { data: results = [], isFetching } = useQuery({
    queryKey: ["ticker-search", debounced],
    queryFn: () => api.searchTickers(debounced),
    enabled: debounced.length >= MIN_QUERY_LEN,
    staleTime: 30_000,
  });

  const add = useMutation({
    mutationFn: (sym: string) => api.addTicker(sym),
    onSuccess: () => {
      setQuery("");
      setOpen(false);
      setError(null);
      qc.invalidateQueries({ queryKey: ["tickers"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["ticker-search"] });
    },
    onError: (e: Error) => {
      try {
        const parsed = JSON.parse(e.message);
        setError(parsed.error ?? e.message);
      } catch {
        setError(e.message);
      }
    },
  });

  // Reset highlight when result list changes
  useEffect(() => {
    setHighlight(0);
  }, [debounced]);

  // Close on outside click
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  function pick(symbol: string) {
    add.mutate(symbol);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    const selectable = results.filter((r) => !r.alreadyAdded);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(selectable.length - 1, h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pickable = selectable[highlight];
      if (pickable) pick(pickable.symbol);
      else if (query.trim()) pick(query.trim().toUpperCase());
    } else if (e.key === "Escape") {
      setOpen(false);
    }
  }

  const selectable = results.filter((r) => !r.alreadyAdded);
  const showDropdown =
    open && debounced.length >= MIN_QUERY_LEN && (results.length > 0 || isFetching);

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-zinc-500" />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Search ticker or company"
          className="w-full rounded border border-zinc-800 bg-zinc-950 py-1 pl-6 pr-2 text-xs text-zinc-100 placeholder:text-zinc-600 focus:border-[var(--color-accent)] focus:outline-none"
          autoComplete="off"
          spellCheck={false}
        />
        {add.isPending && (
          <div className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-zinc-500">
            adding…
          </div>
        )}
      </div>

      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-80 overflow-y-auto rounded-md border border-zinc-700 bg-zinc-900 shadow-2xl">
          {results.length === 0 && isFetching && (
            <div className="px-2.5 py-2 text-[11px] text-zinc-500">Searching…</div>
          )}
          {results.length === 0 && !isFetching && (
            <div className="px-2.5 py-2 text-[11px] text-zinc-500">
              No matches. Press Enter to try
              <span className="ml-1 font-mono text-zinc-300">{query.toUpperCase()}</span>{" "}
              as a symbol.
            </div>
          )}
          {results.length > 0 && (
            <ul className="py-1">
              {results.map((r, i) => {
                const isSelectableIndex = selectable.findIndex((s) => s.symbol === r.symbol);
                const active = isSelectableIndex === highlight && !r.alreadyAdded;
                return (
                  <li key={r.symbol}>
                    <button
                      type="button"
                      onClick={() => !r.alreadyAdded && pick(r.symbol)}
                      onMouseEnter={() => {
                        if (!r.alreadyAdded && isSelectableIndex >= 0) {
                          setHighlight(isSelectableIndex);
                        }
                      }}
                      disabled={r.alreadyAdded}
                      className={cn(
                        "flex w-full items-center gap-2 px-2.5 py-1.5 text-left transition",
                        active
                          ? "bg-emerald-950/40 text-zinc-100"
                          : "text-zinc-300 hover:bg-zinc-800",
                        r.alreadyAdded && "cursor-default opacity-50"
                      )}
                    >
                      <span
                        className={cn(
                          "min-w-[52px] font-mono text-[11px] font-bold tracking-wider",
                          active ? "text-[var(--color-accent)]" : "text-zinc-100"
                        )}
                      >
                        {r.symbol}
                      </span>
                      <span className="line-clamp-1 flex-1 text-[11px] text-zinc-500">
                        {r.name}
                      </span>
                      {r.alreadyAdded ? (
                        <Check className="size-3 text-emerald-500" />
                      ) : (
                        active && <Plus className="size-3 text-[var(--color-accent)]" />
                      )}
                    </button>
                  </li>
                );
              })}
              {selectable.length > 0 && (
                <li className="border-t border-zinc-800 px-2.5 py-1 text-[10px] text-zinc-600">
                  <kbd className="mr-1 rounded border border-zinc-700 bg-zinc-950 px-1 font-mono">↑↓</kbd>
                  navigate
                  <kbd className="mx-1 rounded border border-zinc-700 bg-zinc-950 px-1 font-mono">↵</kbd>
                  add
                  <kbd className="ml-1 rounded border border-zinc-700 bg-zinc-950 px-1 font-mono">esc</kbd>
                </li>
              )}
            </ul>
          )}
        </div>
      )}

      {error && <div className="mt-1.5 text-[11px] text-rose-400">{error}</div>}
    </div>
  );
}
