import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, Inbox as InboxIcon, Plus, Trash2 } from "lucide-react";
import { api } from "@/lib/api";
import { useDesktopNotifications } from "@/hooks/useDesktopNotifications";
import { cn } from "@/lib/utils";
import { titleCase } from "@/lib/format";

export default function Alerts() {
  const qc = useQueryClient();
  const { permission, request } = useDesktopNotifications();
  const { slug = "" } = useParams<{ slug: string }>();

  const { data: alerts = [] } = useQuery({
    queryKey: ["alerts"],
    queryFn: api.listAlerts,
    refetchInterval: 20_000,
  });

  const toggle = useMutation({
    mutationFn: (id: number) => api.toggleAlert(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["alerts"] }),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteAlert(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["alerts"] }),
  });

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="flex items-baseline justify-between">
        <div>
          <h2 className="text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
            Alerts
          </h2>
          <p className="mt-1 text-sm text-zinc-400">
            Fire on any newly-scored article that crosses a relevance / sentiment threshold.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to={`/u/${slug}/inbox`}
            className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
          >
            <InboxIcon className="size-3" /> Open Inbox
          </Link>
          {permission !== "granted" && (
            <button
              onClick={request}
              className="rounded-md border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300 hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
            >
              Enable desktop notifications
            </button>
          )}
        </div>
      </div>

      {alerts.length === 0 ? (
        <div className="my-6 rounded-lg border border-dashed border-zinc-800 bg-zinc-900/20 py-12 text-center">
          <Bell className="mx-auto size-8 text-zinc-700" />
          <p className="mt-3 text-sm text-zinc-300">No alerts yet</p>
          <p className="mt-1 text-xs text-zinc-500">Create one below.</p>
        </div>
      ) : (
        <ul className="mt-4 grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
          {alerts.map((a) => (
            <li
              key={a.id}
              className="flex items-start justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/40 p-3"
            >
              <div className="flex items-start gap-3">
                {a.enabled ? (
                  <Bell className="mt-0.5 size-4 text-[var(--color-accent)]" />
                ) : (
                  <BellOff className="mt-0.5 size-4 text-zinc-600" />
                )}
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-100">{a.name}</span>
                    <span className="rounded bg-zinc-800/60 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-zinc-300 ring-1 ring-zinc-700">
                      {titleCase(a.channel)}
                    </span>
                    {!a.enabled && (
                      <span className="rounded bg-rose-950/40 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-rose-300 ring-1 ring-rose-900/40">
                        paused
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-400">
                    fires when <strong className="text-zinc-200">relevance ≥ {a.minRelevance}</strong>
                    {a.sentimentFilter && (
                      <>
                        {" "}
                        and sentiment is{" "}
                        <strong className="text-zinc-200">{titleCase(a.sentimentFilter)}</strong>
                      </>
                    )}
                    , scope:{" "}
                    <strong className="text-zinc-200">{a.tickerScope || "all"}</strong>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => toggle.mutate(a.id)}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:text-[var(--color-accent)]"
                >
                  {a.enabled ? "Pause" : "Resume"}
                </button>
                <button
                  onClick={() => {
                    if (confirm(`Delete alert "${a.name}"?`)) del.mutate(a.id);
                  }}
                  className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:text-rose-400"
                >
                  <Trash2 className="size-3" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-10 mb-3 text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
        New alert
      </h3>
      <div className="max-w-2xl">
        <AlertForm />
      </div>

      <div className="mt-6 text-xs text-zinc-500">
        <strong className="text-zinc-300">Channels:</strong>
        <ul className="mt-1 list-disc space-y-0.5 pl-5">
          <li>
            <strong>Desktop</strong> — browser notification (requires permission, this tab must be open).
          </li>
          <li>
            <strong>Webhook</strong> — POST JSON to a URL. Works with Slack incoming webhooks, Discord, Zapier, custom endpoints.
          </li>
          <li>
            <strong>Log</strong> — print to the API server console (useful for debugging).
          </li>
        </ul>
      </div>
    </div>
  );
}

function AlertForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [tickerScope, setTickerScope] = useState("all");
  const [minRelevance, setMinRelevance] = useState(8);
  const [sentiment, setSentiment] = useState("");
  const [channel, setChannel] = useState<"log" | "desktop" | "webhook">("desktop");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api.addAlert({
        name,
        tickerScope,
        minRelevance,
        sentimentFilter: sentiment || null,
        channel,
        webhookUrl: channel === "webhook" ? webhookUrl : undefined,
      }),
    onSuccess: () => {
      setName("");
      setErr(null);
      qc.invalidateQueries({ queryKey: ["alerts"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        add.mutate();
      }}
      className="space-y-3 rounded-lg border border-zinc-800 bg-zinc-900/30 p-5"
    >
      <Field label="Name">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Material 8-K events"
          required
          className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[var(--color-accent)] focus:outline-none"
        />
      </Field>

      <div className="grid grid-cols-3 gap-3">
        <Field label="Ticker scope">
          <input
            value={tickerScope}
            onChange={(e) => setTickerScope(e.target.value)}
            placeholder="all or AAPL,NVDA"
            className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100"
          />
        </Field>
        <Field label="Min relevance">
          <select
            value={minRelevance}
            onChange={(e) => setMinRelevance(parseInt(e.target.value, 10))}
            className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100"
          >
            {[5, 6, 7, 8, 9, 10].map((n) => (
              <option key={n} value={n}>
                ≥ {n}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Sentiment">
          <select
            value={sentiment}
            onChange={(e) => setSentiment(e.target.value)}
            className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100"
          >
            <option value="">Any</option>
            <option value="bullish">Bullish only</option>
            <option value="bearish">Bearish only</option>
            <option value="neutral">Neutral only</option>
          </select>
        </Field>
      </div>

      <Field label="Channel">
        <div className="flex gap-2">
          {(["desktop", "webhook", "log"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setChannel(c)}
              className={cn(
                "rounded border px-3 py-1.5 text-xs uppercase tracking-wider transition",
                channel === c
                  ? "border-[var(--color-accent)] bg-emerald-950/40 text-[var(--color-accent)]"
                  : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-100"
              )}
            >
              {c}
            </button>
          ))}
        </div>
      </Field>

      {channel === "webhook" && (
        <Field label="Webhook URL">
          <input
            value={webhookUrl}
            onChange={(e) => setWebhookUrl(e.target.value)}
            type="url"
            placeholder="https://hooks.slack.com/services/..."
            required
            className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100"
          />
        </Field>
      )}

      {err && <div className="text-xs text-rose-400">{err}</div>}

      <button
        type="submit"
        disabled={add.isPending}
        className="flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
      >
        <Plus className="size-3.5" /> {add.isPending ? "Saving…" : "Create alert"}
      </button>
    </form>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        {label}
      </span>
      {children}
    </label>
  );
}
