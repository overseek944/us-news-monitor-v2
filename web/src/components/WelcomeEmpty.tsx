import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import { useCurrentUser } from "@/hooks/useCurrentUser";

export default function WelcomeEmpty({ onOpenSidebar }: { onOpenSidebar?: () => void }) {
  const qc = useQueryClient();
  const { current } = useCurrentUser();
  const [picked, setPicked] = useState<string | null>(null);

  const { data: packs = [] } = useQuery({
    queryKey: ["starter-packs"],
    queryFn: api.starterPacks,
    staleTime: Infinity,
  });

  const apply = useMutation({
    mutationFn: (symbols: string[]) => api.addTickersBulk(symbols),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["tickers"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
  });

  const name = current?.name ?? "there";

  return (
    <div className="mx-auto max-w-2xl px-4 py-12 text-center">
      <div className="inline-flex size-12 items-center justify-center rounded-full bg-emerald-950/40 ring-1 ring-emerald-900/40">
        <TrendingUp className="size-6 text-[var(--color-accent)]" />
      </div>
      <h2 className="mt-4 text-xl font-semibold text-zinc-100">Welcome, {name}.</h2>
      <p className="mt-2 text-sm text-zinc-400">
        This is your personal news monitor. Add stocks you care about — we'll pull news from
        13 sources, score every article for thesis-impact, and surface only what matters.
      </p>

      <div className="mt-8 text-left">
        <h3 className="text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
          Quick-start with a starter pack
        </h3>
        <p className="mt-1 text-xs text-zinc-500">
          One click adds a curated group of stocks to your watchlist. You can add or remove
          individual ones later from the sidebar.
        </p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {packs.map((p) => {
            const active = picked === p.id;
            return (
              <li key={p.id}>
                <button
                  onClick={() => setPicked(p.id)}
                  className={
                    active
                      ? "flex w-full items-start gap-3 rounded-lg border-2 border-[var(--color-accent)] bg-emerald-950/30 p-3 text-left transition"
                      : "flex w-full items-start gap-3 rounded-lg border border-zinc-800 bg-zinc-900/40 p-3 text-left transition hover:border-zinc-700"
                  }
                >
                  <span className="text-2xl leading-none">{p.icon}</span>
                  <div className="flex-1">
                    <div className="text-sm font-semibold text-zinc-100">{p.label}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      {p.symbols.slice(0, 6).join(" · ")}
                      {p.symbols.length > 6 ? ` · +${p.symbols.length - 6}` : ""}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => {
              const pack = packs.find((p) => p.id === picked);
              if (pack) apply.mutate(pack.symbols);
            }}
            disabled={!picked || apply.isPending}
            className="flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-4 py-2 text-sm font-semibold text-zinc-950 hover:opacity-90 disabled:opacity-40"
          >
            <Sparkles className="size-3.5" />
            {apply.isPending
              ? "Adding…"
              : picked
                ? `Add ${packs.find((p) => p.id === picked)?.label}`
                : "Pick a pack above"}
          </button>
          <button
            onClick={onOpenSidebar}
            className="text-xs text-zinc-400 underline-offset-2 hover:text-zinc-200 hover:underline"
          >
            Or add a single stock from the sidebar →
          </button>
        </div>
      </div>

      <p className="mt-10 text-[11px] text-zinc-600">
        Each user has their own watchlist · the news engine is shared · same news, different views
      </p>
    </div>
  );
}
