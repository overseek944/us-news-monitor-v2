import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  Bell,
  Copy,
  ExternalLink,
  Layers,
  Mail,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  User as UserIcon,
  UserPlus,
  Users as UsersIcon,
} from "lucide-react";
import { api, setCurrentUserId } from "@/lib/api";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { formatDate, formatNumber, pluralize } from "@/lib/format";

export default function Admin() {
  const { current } = useCurrentUser();
  const qc = useQueryClient();
  const nav = useNavigate();

  const { data: users = [] } = useQuery({
    queryKey: ["users"],
    queryFn: api.listUsers,
    refetchInterval: 30_000,
  });
  const { data: packs = [] } = useQuery({
    queryKey: ["starter-packs"],
    queryFn: api.starterPacks,
    staleTime: Infinity,
  });
  const { data: builtins = [] } = useQuery({
    queryKey: ["builtin-sources"],
    queryFn: api.builtinSources,
    staleTime: 60_000,
  });

  const create = useMutation({
    mutationFn: (d: { name: string; email?: string; role: "admin" | "user" }) => api.createUser(d),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });
  const del = useMutation({
    mutationFn: (id: number) => api.deleteUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["users"] }),
  });

  const [pendingPackByUser, setPendingPackByUser] = useState<Record<number, string>>({});

  async function applyPack(userId: number) {
    const packId = pendingPackByUser[userId];
    if (!packId) return;
    const pack = packs.find((p) => p.id === packId);
    if (!pack) return;
    const previous = current?.id ?? null;
    setCurrentUserId(userId);
    try {
      await api.addTickersBulk(pack.symbols);
    } finally {
      if (previous !== null) setCurrentUserId(previous);
      setPendingPackByUser((p) => {
        const n = { ...p };
        delete n[userId];
        return n;
      });
      qc.invalidateQueries({ queryKey: ["users"] });
    }
  }

  if (!current) {
    return <div className="p-12 text-center text-sm text-zinc-500">Loading…</div>;
  }
  if (current.role !== "admin") {
    return (
      <div className="p-12 text-center text-sm text-zinc-500">
        Admin access required.{" "}
        <Link to={`/u/${current.slug}`} className="text-[var(--color-accent)] underline">
          Back to your feed
        </Link>
      </div>
    );
  }

  // System-wide stats
  const totalUsers = users.length;
  const totalAdmins = users.filter((u) => u.role === "admin").length;
  const totalTickers = users.reduce((s, u) => s + (u.tickerCount ?? 0), 0); // sum of watchlist entries
  const totalAlerts = users.reduce((s, u) => s + (u.alertCount ?? 0), 0);
  const totalCustomSources = users.reduce((s, u) => s + (u.customSourceCount ?? 0), 0);
  const totalBuiltinItems = builtins.reduce((s, b) => s + (b.count ?? 0), 0);

  return (
    <div className="h-full overflow-y-auto px-4 py-5 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        {/* Header */}
        <div className="mb-6 flex flex-wrap items-baseline justify-between gap-y-2">
          <div>
            <h1 className="flex items-center gap-2 text-lg font-semibold">
              <ShieldCheck className="size-5 text-[var(--color-accent)]" />
              Admin · Central dashboard
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              One news engine, many users. Add a team member and they get their own bookmarkable URL
              at <code className="rounded bg-zinc-900 px-1 py-0.5">/u/&lt;name&gt;</code>.
            </p>
          </div>
        </div>

        {/* Stats grid */}
        <div className="mb-6 grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
          <Stat icon={UsersIcon} label="Users" value={formatNumber(totalUsers)} sub={`${totalAdmins} admin`} />
          <Stat icon={UserIcon} label="Watchlist entries" value={formatNumber(totalTickers)} sub="across all users" />
          <Stat icon={Layers} label="Built-in sources" value={String(builtins.length)} sub="all active" />
          <Stat icon={Activity} label="Articles ingested" value={formatNumber(totalBuiltinItems)} sub="total" />
          <Stat icon={Bell} label="Alerts" value={formatNumber(totalAlerts)} sub={`across users`} />
          <Stat icon={Sparkles} label="Custom sources" value={formatNumber(totalCustomSources)} sub="user-added" />
        </div>

        {/* Add-user form */}
        <AddUserForm onCreate={(d) => create.mutateAsync(d).catch(() => null)} />

        {/* User grid */}
        <h2 className="mt-8 mb-3 text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
          Team members ({users.length})
        </h2>

        <ul className="grid gap-2 xl:grid-cols-2">
          {users.map((u) => {
            const isMe = u.id === current.id;
            const empty = (u.tickerCount ?? 0) === 0;
            return (
              <li
                key={u.id}
                className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4 transition hover:border-zinc-700"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    {u.role === "admin" ? (
                      <ShieldCheck className="mt-0.5 size-4 text-[var(--color-accent)]" />
                    ) : (
                      <UserIcon className="mt-0.5 size-4 text-zinc-500" />
                    )}
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100">{u.name}</span>
                        <span
                          className={
                            u.role === "admin"
                              ? "rounded bg-emerald-950/40 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-[var(--color-accent)] ring-1 ring-emerald-900/40"
                              : "rounded bg-zinc-800/60 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-zinc-300 ring-1 ring-zinc-700"
                          }
                        >
                          {u.role}
                        </span>
                        {isMe && (
                          <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                            ← you
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 font-mono text-[11px] text-zinc-500">
                        <Link
                          to={`/u/${u.slug}`}
                          className="text-[var(--color-accent)] hover:underline"
                        >
                          /u/{u.slug}
                        </Link>
                        <button
                          onClick={() => navigator.clipboard.writeText(`${window.location.origin}/u/${u.slug}`)}
                          className="ml-1 text-zinc-600 hover:text-zinc-300"
                          title="Copy link"
                        >
                          <Copy className="size-3" />
                        </button>
                      </div>
                      {u.email && (
                        <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                          <Mail className="size-3" />
                          {u.email}
                        </div>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          `Delete user "${u.name}"? Their watchlist, alerts, and custom sources will be removed. Shared news data is preserved.`
                        )
                      ) {
                        del.mutate(u.id);
                      }
                    }}
                    disabled={isMe}
                    title={isMe ? "Can't delete yourself" : undefined}
                    className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-400 hover:text-rose-400 disabled:opacity-30 disabled:hover:text-zinc-400"
                  >
                    <Trash2 className="size-3" />
                  </button>
                </div>

                {/* Activity stats */}
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-zinc-400">
                  <span>{pluralize(u.tickerCount, "stock")}</span>
                  <span>· {pluralize(u.alertCount, "alert")}</span>
                  <span>· {pluralize(u.customSourceCount, "custom source")}</span>
                  <span>· joined {formatDate(u.createdAt)}</span>
                </div>

                {/* Actions */}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {empty && (
                    <div className="flex items-center gap-1">
                      <select
                        value={pendingPackByUser[u.id] ?? ""}
                        onChange={(e) =>
                          setPendingPackByUser((p) => ({ ...p, [u.id]: e.target.value }))
                        }
                        className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                      >
                        <option value="">Starter pack…</option>
                        {packs.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.icon} {p.label} ({p.symbols.length})
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => applyPack(u.id)}
                        disabled={!pendingPackByUser[u.id]}
                        className="flex items-center gap-1 rounded bg-[var(--color-accent)] px-2 py-1 text-xs font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
                      >
                        <Sparkles className="size-3" />
                        Apply
                      </button>
                    </div>
                  )}
                  <Link
                    to={`/u/${u.slug}`}
                    className="ml-auto flex items-center gap-1 rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-300 hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
                  >
                    Open dashboard <ExternalLink className="size-3" />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Source health */}
        <h2 className="mt-10 mb-3 text-[11px] font-semibold uppercase tracking-[1.5px] text-zinc-500">
          News engine · source health
        </h2>
        <p className="mb-3 text-xs text-zinc-500">
          One copy of each source runs for everyone — articles are shared across users. Counts are
          ingested-since-launch.
        </p>
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {builtins.map((s) => (
            <li
              key={s.name}
              className="flex items-center justify-between rounded border border-zinc-800 bg-zinc-900/30 px-2.5 py-1.5 text-xs"
            >
              <span className="text-zinc-200">{s.label}</span>
              <span className="font-mono text-zinc-500">{formatNumber(s.count)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-8 rounded-lg border border-zinc-800 bg-zinc-900/30 p-4 text-xs text-zinc-400">
          <strong className="block mb-1 text-zinc-200">How sharing works</strong>
          The news engine is shared — every ticker is polled once for everyone. Each user's view is
          their own watchlist, custom sources, and alerts. Adding the same ticker on two users
          doesn't double the work — they both see the same news, dated from when each added it.
        </div>
      </div>
    </div>
  );
}

function AddUserForm({
  onCreate,
}: {
  onCreate: (d: { name: string; email?: string; role: "admin" | "user" }) => Promise<unknown>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"admin" | "user">("user");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [lastCreated, setLastCreated] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setErr(null);
    try {
      await onCreate({ name: name.trim(), email: email.trim() || undefined, role });
      setLastCreated(name.trim());
      setName("");
      setEmail("");
      setRole("user");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="rounded-lg border border-zinc-800 bg-zinc-900/40 p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-medium text-zinc-200">
        <UserPlus className="size-4 text-[var(--color-accent)]" /> Add a new user
      </div>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-[1fr_1fr_160px_120px]">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name (e.g. Sarah Chen)"
          required
          className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[var(--color-accent)] focus:outline-none"
        />
        <input
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email (optional)"
          type="email"
          className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[var(--color-accent)] focus:outline-none"
        />
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as "admin" | "user")}
          className="rounded border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-200"
        >
          <option value="user">Regular user</option>
          <option value="admin">Admin</option>
        </select>
        <button
          type="submit"
          disabled={submitting || !name.trim()}
          className="flex items-center justify-center gap-1.5 rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-sm font-medium text-zinc-950 hover:opacity-90 disabled:opacity-40"
        >
          <Plus className="size-3.5" />
          {submitting ? "Adding…" : "Add user"}
        </button>
      </div>
      {err && <div className="mt-2 text-xs text-rose-400">{err}</div>}
      {lastCreated && !err && (
        <div className="mt-2 text-xs text-emerald-300">
          ✓ Added "{lastCreated}". Scroll down to find their row + apply a starter pack.
        </div>
      )}
      <p className="mt-2 text-[11px] text-zinc-500">
        Each user gets their own URL at <code className="rounded bg-zinc-900 px-1 py-0.5">/u/&lt;name&gt;</code>.
        Regular users only see their own watchlist; admins can switch between any user via the
        dropdown.
      </p>
    </form>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  sub,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/40 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[9px] font-semibold uppercase tracking-wider text-zinc-500">
        <Icon className="size-3" />
        {label}
      </div>
      <div className="mt-1 font-mono text-lg font-semibold text-zinc-100">{value}</div>
      {sub && <div className="text-[10px] text-zinc-500">{sub}</div>}
    </div>
  );
}

// silence unused
void useNavigate;
