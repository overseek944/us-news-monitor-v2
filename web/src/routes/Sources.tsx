import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AtSign,
  BookOpen,
  Check,
  Database,
  Mail,
  Pause,
  Play,
  Rss,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { api } from "@/lib/api";
import { formatDateTime, nonEmpty, timeAgo } from "@/lib/format";

export default function Sources() {
  const qc = useQueryClient();

  const { data: builtins = [] } = useQuery({
    queryKey: ["builtin-sources"],
    queryFn: api.builtinSources,
  });

  const { data: customs = [] } = useQuery({
    queryKey: ["custom-sources"],
    queryFn: api.customSources,
  });

  const toggle = useMutation({
    mutationFn: (id: number) => api.toggleCustomSource(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["custom-sources"] }),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteCustomSource(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["custom-sources"] }),
  });

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <h2 className="text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
        Built-in sources
      </h2>
      <p className="mt-1 mb-4 text-sm text-zinc-400">
        Active for every ticker on your watchlist. Polled on the global cadence.
      </p>
      <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
        {builtins.map((s) => (
          <li
            key={s.name}
            className="flex items-start justify-between gap-3 rounded-md border border-zinc-800 bg-zinc-900/40 p-3"
          >
            <div className="flex items-start gap-3">
              <Database className="mt-0.5 size-4 text-zinc-500" />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-zinc-100">{s.label}</span>
                  {typeof s.count === "number" && (
                    <span className="rounded bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 ring-1 ring-zinc-800">
                      {s.count.toLocaleString()} items
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs text-zinc-400">{s.description}</div>
              </div>
            </div>
            <span className="rounded-full bg-emerald-950/40 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300 ring-1 ring-emerald-900/40">
              active
            </span>
          </li>
        ))}
      </ul>

      <h2 className="mt-10 text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
        Custom sources ({customs.length})
      </h2>
      <p className="mt-1 mb-4 text-sm text-zinc-400">
        RSS / Atom feeds and IMAP mailboxes. Items matched against your watchlist by ticker or company name.
      </p>

      {customs.length > 0 && (
        <ul className="mb-6 grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
          {customs.map((cs) => {
            let cfg: Record<string, unknown> = {};
            try {
              cfg = JSON.parse(cs.configJson);
            } catch {
              // ignore
            }
            const urlTemplate = nonEmpty(String(cfg.url_template ?? ""));
            const username = nonEmpty(String(cfg.username ?? ""));
            const host = nonEmpty(String(cfg.host ?? ""));
            const handle = nonEmpty(String(cfg.handle ?? ""));
            const instance = nonEmpty(String(cfg.instance ?? ""));
            const pubUrl = nonEmpty(String(cfg.pubUrl ?? ""));
            let detail: string | null = null;
            if (cs.kind === "rss") detail = urlTemplate;
            else if (cs.kind === "imap" && username && host) detail = `${username} @ ${host}`;
            else if (cs.kind === "nitter" && handle)
              detail = `@${handle} via ${instance ?? "nitter.net"}`;
            else if (cs.kind === "substack_paid" && pubUrl) detail = pubUrl;
            return (
              <li
                key={cs.id}
                className="flex items-start justify-between gap-4 rounded-lg border-l-2 border-l-[var(--color-accent)] border border-zinc-800 bg-zinc-900/40 p-3.5"
              >
                <div className="flex items-start gap-3">
                  {cs.kind === "rss" && <Rss className="mt-0.5 size-4 text-orange-400" />}
                  {cs.kind === "imap" && <Mail className="mt-0.5 size-4 text-sky-400" />}
                  {cs.kind === "nitter" && <AtSign className="mt-0.5 size-4 text-blue-400" />}
                  {cs.kind === "substack_paid" && (
                    <BookOpen className="mt-0.5 size-4 text-amber-400" />
                  )}
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-zinc-100">✦ {cs.name}</span>
                      <span className="rounded bg-zinc-900 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-zinc-400 ring-1 ring-zinc-800">
                        {cs.kind}
                      </span>
                      {!cs.enabled && (
                        <span className="rounded bg-rose-950/40 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-rose-300 ring-1 ring-rose-900/40">
                          paused
                        </span>
                      )}
                    </div>
                    {detail && (
                      <div className="font-mono text-[11px] text-zinc-500 break-all">{detail}</div>
                    )}
                    <div className="text-[10px] text-zinc-600">
                      scope: <span className="text-zinc-500">{cs.tickerScope || "all"}</span>
                      {" · "}
                      last polled:{" "}
                      <span
                        className="text-zinc-500"
                        title={
                          cs.lastPolledAt ? formatDateTime(cs.lastPolledAt) : "Never polled yet"
                        }
                      >
                        {cs.lastPolledAt ? timeAgo(cs.lastPolledAt) : "never"}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => toggle.mutate(cs.id)}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:text-[var(--color-accent)]"
                  >
                    {cs.enabled ? <Pause className="size-3" /> : <Play className="size-3" />}
                  </button>
                  <button
                    onClick={() => {
                      if (confirm(`Delete custom source "${cs.name}"?`)) del.mutate(cs.id);
                    }}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:text-rose-400"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="grid gap-3 md:grid-cols-2 2xl:grid-cols-2">
        <RssForm />
        <ImapForm />
        <NitterForm />
        <SubstackPaidForm />
      </div>

      <div className="mt-6 rounded-lg border border-amber-900/40 bg-amber-950/15 p-3.5 text-xs text-amber-200">
        <strong>⚠ Local POC notice.</strong> IMAP passwords are stored in plaintext in
        <code className="mx-1 rounded bg-amber-950/40 px-1 py-0.5">data/monitor.db</code>
        on this machine. Fine for single-user localhost; for shared deployment, encrypt at rest, switch IMAP to OAuth, and move secrets to a vault.
      </div>
    </div>
  );
}

function RssForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [urlTemplate, setUrlTemplate] = useState("");
  const [scope, setScope] = useState("all");
  const [err, setErr] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () => api.addRssSource({ name, urlTemplate, tickerScope: scope }),
    onSuccess: () => {
      setName("");
      setUrlTemplate("");
      setScope("all");
      setErr(null);
      qc.invalidateQueries({ queryKey: ["custom-sources"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-5">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
        <Rss className="size-4 text-orange-400" /> Add RSS / Atom feed
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        For per-ticker feeds, use{" "}
        <code className="rounded bg-zinc-800 px-1 py-0.5">{"{ticker}"}</code> in the URL. For
        global feeds, items match against watchlist tickers.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="mt-3 space-y-2"
      >
        <Input label="Name" value={name} onChange={setName} placeholder="e.g. Above Avalon" required />
        <Input
          label="URL template"
          value={urlTemplate}
          onChange={setUrlTemplate}
          placeholder="https://aboveavalon.substack.com/feed"
          required
        />
        <Input
          label="Ticker scope"
          value={scope}
          onChange={setScope}
          placeholder="all  or  AAPL,NVDA"
        />
        {err && <div className="text-xs text-rose-400">{err}</div>}
        <button
          type="submit"
          disabled={add.isPending}
          className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
        >
          {add.isPending ? "Adding…" : "Add RSS source"}
        </button>
      </form>
    </div>
  );
}

function ImapForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [host, setHost] = useState("imap.gmail.com");
  const [port, setPort] = useState(993);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [folder, setFolder] = useState("INBOX");
  const [scope, setScope] = useState("all");
  const [err, setErr] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api.addImapSource({
        name,
        host,
        port,
        username,
        password,
        folder,
        tickerScope: scope,
      }),
    onSuccess: () => {
      setName("");
      setUsername("");
      setPassword("");
      setErr(null);
      qc.invalidateQueries({ queryKey: ["custom-sources"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-5">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
        <Mail className="size-4 text-sky-400" /> Add Email (IMAP) source
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Gmail: enable 2-step verification → create an App Password → use that as the password.
        Host <code className="rounded bg-zinc-800 px-1 py-0.5">imap.gmail.com</code>, port{" "}
        <code className="rounded bg-zinc-800 px-1 py-0.5">993</code>.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="mt-3 space-y-2"
      >
        <Input label="Name" value={name} onChange={setName} placeholder="e.g. My Newsletters" required />
        <div className="grid grid-cols-3 gap-2">
          <div className="col-span-2">
            <Input label="Host" value={host} onChange={setHost} required />
          </div>
          <Input label="Port" value={String(port)} onChange={(v) => setPort(parseInt(v, 10) || 993)} required />
        </div>
        <Input label="Username" value={username} onChange={setUsername} placeholder="you@example.com" required />
        <Input label="Password" value={password} onChange={setPassword} type="password" required />
        <div className="grid grid-cols-2 gap-2">
          <Input label="Folder" value={folder} onChange={setFolder} />
          <Input label="Ticker scope" value={scope} onChange={setScope} />
        </div>
        {err && <div className="text-xs text-rose-400">{err}</div>}
        <button
          type="submit"
          disabled={add.isPending}
          className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
        >
          {add.isPending ? "Connecting…" : "Add IMAP source"}
        </button>
      </form>
    </div>
  );
}

function NitterForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [instance, setInstance] = useState("nitter.net");
  const [scope, setScope] = useState("all");
  const [err, setErr] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api.addNitterSource({ name, handle, instance, tickerScope: scope }),
    onSuccess: () => {
      setName("");
      setHandle("");
      setErr(null);
      qc.invalidateQueries({ queryKey: ["custom-sources"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-5">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
        <AtSign className="size-4 text-blue-400" /> Add Twitter / X account (via Nitter)
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Twitter killed its public API. Nitter is an open-source Twitter mirror with public
        RSS. Most public instances are unreliable — if{" "}
        <code className="rounded bg-zinc-800 px-1 py-0.5">nitter.net</code> fails, try{" "}
        <code className="rounded bg-zinc-800 px-1 py-0.5">nitter.poast.org</code> or self-host.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="mt-3 space-y-2"
      >
        <Input label="Name" value={name} onChange={setName} placeholder="e.g. Lyn Alden" required />
        <Input
          label="Twitter handle (without @)"
          value={handle}
          onChange={setHandle}
          placeholder="LynAldenContact"
          required
        />
        <Input
          label="Nitter instance"
          value={instance}
          onChange={setInstance}
          placeholder="nitter.net"
        />
        <Input
          label="Ticker scope"
          value={scope}
          onChange={setScope}
          placeholder="all  or  AAPL,NVDA"
        />
        {err && <div className="text-xs text-rose-400">{err}</div>}
        <button
          type="submit"
          disabled={add.isPending}
          className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
        >
          {add.isPending ? "Adding…" : "Add Twitter source"}
        </button>
      </form>
    </div>
  );
}

function SubstackPaidForm() {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [pubUrl, setPubUrl] = useState("");
  const [scope, setScope] = useState("all");
  const [err, setErr] = useState<string | null>(null);

  const { data: auth } = useQuery({
    queryKey: ["auth-status"],
    queryFn: api.authStatus,
    refetchInterval: 30_000,
  });

  const add = useMutation({
    mutationFn: () =>
      api.addSubstackPaidSource({ name, pubUrl, tickerScope: scope }),
    onSuccess: () => {
      setName("");
      setPubUrl("");
      setErr(null);
      qc.invalidateQueries({ queryKey: ["custom-sources"] });
    },
    onError: (e: Error) => setErr(e.message),
  });

  const authed = !!auth?.substack;

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/30 p-5">
      <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
        <BookOpen className="size-4 text-amber-400" /> Add Substack Paid publication
      </div>
      <p className="mt-1 text-xs text-zinc-500">
        Pulls full post titles + excerpts (incl. paid posts) by reusing your logged-in browser
        session. One-time setup: run{" "}
        <code className="rounded bg-zinc-800 px-1 py-0.5">npm run capture:substack</code> in
        the <code className="rounded bg-zinc-800 px-1 py-0.5">api/</code> directory to log in
        once.
      </p>

      <div
        className={
          authed
            ? "mt-3 flex items-center gap-2 rounded border border-emerald-900/40 bg-emerald-950/20 px-2.5 py-1.5 text-xs text-emerald-300"
            : "mt-3 flex items-center gap-2 rounded border border-amber-900/40 bg-amber-950/20 px-2.5 py-1.5 text-xs text-amber-300"
        }
      >
        {authed ? (
          <>
            <Check className="size-3.5" /> Substack auth captured — paid posts will load with
            your subscription.
          </>
        ) : (
          <>
            <TriangleAlert className="size-3.5" /> No Substack auth saved yet — only public/free
            posts will load. Run the capture script above.
          </>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate();
        }}
        className="mt-3 space-y-2"
      >
        <Input
          label="Name"
          value={name}
          onChange={setName}
          placeholder="e.g. Stratechery"
          required
        />
        <Input
          label="Publication URL"
          value={pubUrl}
          onChange={setPubUrl}
          placeholder="https://stratechery.com  or  https://example.substack.com"
          required
        />
        <Input
          label="Ticker scope"
          value={scope}
          onChange={setScope}
          placeholder="all  or  AAPL,NVDA"
        />
        {err && <div className="text-xs text-rose-400">{err}</div>}
        <button
          type="submit"
          disabled={add.isPending}
          className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
        >
          {add.isPending ? "Adding…" : "Add Substack Paid"}
        </button>
      </form>
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
        {label}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[var(--color-accent)] focus:outline-none"
        {...rest}
      />
    </label>
  );
}
