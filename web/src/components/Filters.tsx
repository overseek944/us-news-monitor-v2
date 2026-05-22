import { useEffect, useRef, useState } from "react";
import {
  ArrowDownAZ,
  ArrowDownNarrowWide,
  Check,
  ChevronDown,
  LayoutGrid,
  Rows,
  Filter as FilterIcon,
  X,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { titleCase } from "@/lib/format";
import type { Density, FeedFilters, SortOrder, TimeRange } from "@/lib/types";

interface Props {
  filters: FeedFilters;
  onChange: (next: FeedFilters) => void;
  density: Density;
  onDensityChange: (d: Density) => void;
  resultCount?: number;
}

const TIME_OPTIONS: Array<{ value: TimeRange; label: string }> = [
  { value: "all", label: "Any time" },
  { value: "1h", label: "Last hour" },
  { value: "24h", label: "Last 24h" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
];

const SORT_OPTIONS: Array<{ value: SortOrder; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "relevance", label: "Most relevant" },
  { value: "novelty", label: "Most novel" },
];

const SENTIMENT_OPTIONS = [
  { value: undefined, label: "Any" },
  { value: "bullish", label: "Bullish" },
  { value: "bearish", label: "Bearish" },
  { value: "neutral", label: "Neutral" },
];

const RELEVANCE_OPTIONS = [
  { value: 0, label: "Any" },
  { value: 4, label: "≥ 4" },
  { value: 6, label: "≥ 6" },
  { value: 8, label: "≥ 8" },
];

export default function Filters({
  filters,
  onChange,
  density,
  onDensityChange,
  resultCount,
}: Props) {
  const [open, setOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  const { data: sources = [] } = useQuery({
    queryKey: ["builtin-sources"],
    queryFn: api.builtinSources,
    staleTime: 60_000,
  });
  const { data: categoryStats = [] } = useQuery({
    queryKey: ["feed-categories"],
    queryFn: api.feedCategories,
    staleTime: 60_000,
  });

  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!popoverRef.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const set = (patch: Partial<FeedFilters>) => onChange({ ...filters, ...patch });
  const toggleInArray = <T,>(arr: T[] | undefined, value: T): T[] => {
    const cur = arr ?? [];
    return cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
  };

  const activeFilterCount = countActive(filters);
  const sortLabel = SORT_OPTIONS.find((s) => s.value === (filters.sort ?? "newest"))?.label ?? "Newest";

  function clearAll() {
    onChange({
      includeBackfill: filters.includeBackfill,
    });
    setOpen(false);
  }

  return (
    <div className="sticky top-0 z-20 border-b border-zinc-800 bg-zinc-900/80 backdrop-blur">
      {/* Active chips row */}
      {activeFilterCount > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-b border-zinc-800/50 px-3 py-1.5 sm:px-4">
          {filters.sources?.map((s) => (
            <Chip key={`s-${s}`} onRemove={() => set({ sources: filters.sources!.filter((x) => x !== s) })}>
              {sources.find((src) => src.name === s)?.label ?? s}
            </Chip>
          ))}
          {filters.categories?.map((c) => (
            <Chip key={`c-${c}`} onRemove={() => set({ categories: filters.categories!.filter((x) => x !== c) })}>
              {titleCase(c)}
            </Chip>
          ))}
          {filters.sentiment && (
            <Chip onRemove={() => set({ sentiment: undefined })}>{titleCase(filters.sentiment)}</Chip>
          )}
          {!!filters.minRelevance && filters.minRelevance > 0 && (
            <Chip onRemove={() => set({ minRelevance: 0 })}>Relevance ≥ {filters.minRelevance}</Chip>
          )}
          {filters.timeRange && filters.timeRange !== "all" && (
            <Chip onRemove={() => set({ timeRange: "all" })}>
              {TIME_OPTIONS.find((t) => t.value === filters.timeRange)?.label}
            </Chip>
          )}
          {filters.includeBackfill && (
            <Chip onRemove={() => set({ includeBackfill: false })}>Backfill on</Chip>
          )}
          <button
            onClick={clearAll}
            className="ml-auto text-[10px] uppercase tracking-wider text-zinc-500 hover:text-rose-400"
          >
            Clear all
          </button>
        </div>
      )}

      {/* Controls row */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 sm:px-4">
        <div ref={popoverRef} className="relative">
          <button
            onClick={() => setOpen((o) => !o)}
            className={cn(
              "flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition",
              activeFilterCount > 0
                ? "border-[var(--color-accent)] bg-emerald-950/40 text-[var(--color-accent)]"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700 hover:text-zinc-100"
            )}
          >
            <FilterIcon className="size-3" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="rounded bg-[var(--color-accent)] px-1 font-mono text-[10px] text-zinc-950">
                {activeFilterCount}
              </span>
            )}
            <ChevronDown className={cn("size-3 transition", open && "rotate-180")} />
          </button>

          {open && (
            <div className="absolute left-0 top-full z-30 mt-1 grid w-[28rem] max-w-[calc(100vw-2rem)] grid-cols-1 gap-3 rounded-lg border border-zinc-700 bg-zinc-900 p-3 shadow-2xl sm:w-[34rem] sm:grid-cols-2">
              <Group label="Time">
                <Pills
                  options={TIME_OPTIONS}
                  active={filters.timeRange ?? "all"}
                  onSelect={(v) => set({ timeRange: v })}
                />
              </Group>
              <Group label="Sentiment">
                <Pills
                  options={SENTIMENT_OPTIONS as Array<{ value: any; label: string }>}
                  active={filters.sentiment ?? undefined}
                  onSelect={(v) => set({ sentiment: v })}
                />
              </Group>
              <Group label="Min relevance">
                <Pills
                  options={RELEVANCE_OPTIONS}
                  active={filters.minRelevance ?? 0}
                  onSelect={(v) => set({ minRelevance: v as number })}
                />
              </Group>
              <Group label="Include pre-add backfill">
                <label className="mt-1 flex items-center gap-2 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={filters.includeBackfill ?? false}
                    onChange={(e) => set({ includeBackfill: e.target.checked })}
                    className="accent-[var(--color-accent)]"
                  />
                  Show items published before you added each ticker
                </label>
              </Group>

              <Group label={`Sources (${filters.sources?.length ?? 0})`} className="sm:col-span-2">
                <div className="flex flex-wrap gap-1">
                  {sources.map((s) => {
                    const isActive = filters.sources?.includes(s.name);
                    return (
                      <button
                        key={s.name}
                        onClick={() =>
                          set({ sources: toggleInArray(filters.sources, s.name) })
                        }
                        className={cn(
                          "rounded border px-2 py-0.5 text-[11px] transition",
                          isActive
                            ? "border-[var(--color-accent)] bg-emerald-950/40 text-[var(--color-accent)]"
                            : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                        )}
                      >
                        {isActive && <Check className="mr-1 inline size-2.5" />}
                        {s.label}
                        {s.count !== undefined && (
                          <span className="ml-1 text-zinc-500">· {s.count}</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </Group>

              <Group label={`Categories (${filters.categories?.length ?? 0})`} className="sm:col-span-2">
                {categoryStats.length === 0 ? (
                  <div className="text-[11px] text-zinc-500">
                    No categories yet. AI scoring assigns these automatically.
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {categoryStats.map((c) => {
                      const isActive = filters.categories?.includes(c.category);
                      return (
                        <button
                          key={c.category}
                          onClick={() =>
                            set({ categories: toggleInArray(filters.categories, c.category) })
                          }
                          className={cn(
                            "rounded border px-2 py-0.5 text-[11px] transition",
                            isActive
                              ? "border-[var(--color-accent)] bg-emerald-950/40 text-[var(--color-accent)]"
                              : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
                          )}
                        >
                          {isActive && <Check className="mr-1 inline size-2.5" />}
                          {titleCase(c.category)}
                          <span className="ml-1 text-zinc-500">· {c.n}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </Group>

              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  onClick={clearAll}
                  className="rounded border border-zinc-800 px-2 py-1 text-[11px] text-zinc-400 hover:border-rose-900 hover:text-rose-400"
                >
                  Clear filters
                </button>
                <button
                  onClick={() => setOpen(false)}
                  className="rounded bg-[var(--color-accent)] px-2.5 py-1 text-[11px] font-medium text-zinc-950"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sort */}
        <SortDropdown value={filters.sort ?? "newest"} onChange={(v) => set({ sort: v })} label={sortLabel} />

        {/* Density */}
        <div className="flex overflow-hidden rounded border border-zinc-800">
          <button
            onClick={() => onDensityChange("comfortable")}
            className={cn(
              "flex items-center gap-1 px-2 py-1 text-[11px]",
              density === "comfortable"
                ? "bg-zinc-800 text-zinc-100"
                : "bg-zinc-950 text-zinc-500 hover:text-zinc-300"
            )}
            title="Comfortable"
          >
            <LayoutGrid className="size-3" />
          </button>
          <button
            onClick={() => onDensityChange("compact")}
            className={cn(
              "flex items-center gap-1 px-2 py-1 text-[11px]",
              density === "compact"
                ? "bg-zinc-800 text-zinc-100"
                : "bg-zinc-950 text-zinc-500 hover:text-zinc-300"
            )}
            title="Compact"
          >
            <Rows className="size-3" />
          </button>
        </div>

        {resultCount !== undefined && (
          <span className="ml-auto text-[11px] text-zinc-500">
            {resultCount} {resultCount === 1 ? "match" : "matches"}
          </span>
        )}
      </div>
    </div>
  );
}

function SortDropdown({
  value,
  onChange,
  label,
}: {
  value: SortOrder;
  onChange: (v: SortOrder) => void;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDocClick(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-700"
      >
        <ArrowDownNarrowWide className="size-3" />
        <span>{label}</span>
        <ChevronDown className={cn("size-3 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 min-w-[150px] rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-2xl">
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.value}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center gap-2 px-2.5 py-1 text-left text-[11px] hover:bg-zinc-800",
                value === o.value ? "text-[var(--color-accent)]" : "text-zinc-300"
              )}
            >
              {value === o.value && <Check className="size-3" />}
              {value !== o.value && <span className="w-3" />}
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Chip({ children, onRemove }: { children: React.ReactNode; onRemove: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-900/40 bg-emerald-950/30 px-2 py-0.5 text-[10px] text-[var(--color-accent)]">
      {children}
      <button onClick={onRemove} className="text-zinc-500 hover:text-rose-400">
        <X className="size-2.5" />
      </button>
    </span>
  );
}

function Group({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        {label}
      </div>
      {children}
    </div>
  );
}

function Pills<T>({
  options,
  active,
  onSelect,
}: {
  options: Array<{ value: T; label: string }>;
  active: T;
  onSelect: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => {
        const isActive = active === o.value;
        return (
          <button
            key={String(o.value)}
            onClick={() => onSelect(o.value)}
            className={cn(
              "rounded border px-2 py-0.5 text-[11px] transition",
              isActive
                ? "border-[var(--color-accent)] bg-emerald-950/40 text-[var(--color-accent)]"
                : "border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-zinc-700"
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function countActive(f: FeedFilters): number {
  let n = 0;
  if (f.sources?.length) n += f.sources.length;
  if (f.categories?.length) n += f.categories.length;
  if (f.sentiment) n += 1;
  if (f.minRelevance && f.minRelevance > 0) n += 1;
  if (f.timeRange && f.timeRange !== "all") n += 1;
  if (f.includeBackfill) n += 1;
  return n;
}

// silence unused import lint when ArrowDownAZ isn't directly used (kept for future)
void ArrowDownAZ;
