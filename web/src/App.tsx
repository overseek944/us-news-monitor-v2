import { useEffect } from "react";
import { Outlet, NavLink, useParams, Link, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowLeft,
  Bell,
  Inbox as InboxIcon,
  Layers,
  RefreshCw,
  Search as SearchIcon,
  ShieldCheck,
  Sparkles,
  Circle,
  Users as UsersIcon,
} from "lucide-react";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatNumber, pluralize } from "@/lib/format";
import SearchBar from "@/components/SearchBar";
import UserSwitcher from "@/components/UserSwitcher";
import { useSSE } from "@/hooks/useSSE";
import { useDesktopNotifications } from "@/hooks/useDesktopNotifications";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useInboxLastSeen } from "@/hooks/useInboxLastSeen";

interface AlertFiredEvent {
  alert: { id: number; name: string };
  article: { title: string; relevance: number | null; thesisImpact: string | null; url: string };
  ticker: { symbol: string };
}

export default function App() {
  const qc = useQueryClient();
  const { notify } = useDesktopNotifications();
  const { slug } = useParams<{ slug?: string }>();
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin");
  const inUserDashboard = !!slug;

  const { data: stats } = useQuery({
    queryKey: ["stats"],
    queryFn: api.stats,
    refetchInterval: 15_000,
    enabled: inUserDashboard,
  });

  useSSE({
    "articles.new": () => {
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["tickers"] });
    },
    "article.scored": () => {
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
    },
    "ticker.added": () => {
      qc.invalidateQueries({ queryKey: ["tickers"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
    },
    "ticker.removed": () => qc.invalidateQueries({ queryKey: ["tickers"] }),
    "alert.fired": (data: unknown) => {
      const e = data as AlertFiredEvent;
      notify(`◉ ${e.ticker.symbol} · ${e.alert.name}`, {
        body: e.article.thesisImpact || e.article.title,
        tag: `alert-${e.alert.id}-${e.ticker.symbol}`,
      });
    },
  });

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key !== "/") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      const search = document.querySelector<HTMLInputElement>('input[data-search-input]');
      if (search) {
        e.preventDefault();
        search.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function pollNow() {
    await api.pollNow();
  }

  const { current: meUser, users } = useCurrentUser();
  const viewingUser = slug ? users.find((u) => u.slug === slug) : null;
  const meIsAdmin = meUser?.role === "admin";
  const impersonating = meIsAdmin && viewingUser && viewingUser.id !== meUser?.id;

  const userBase = slug ? `/u/${slug}` : "";

  // Inbox unread badge (counts fires newer than last-seen for THIS user-slug)
  const { lastSeen: inboxLastSeen } = useInboxLastSeen(slug);
  const { data: inbox } = useQuery({
    queryKey: ["inbox"],
    queryFn: api.inbox,
    refetchInterval: 30_000,
    enabled: inUserDashboard,
  });
  const inboxUnread = (inbox?.items ?? []).filter((r) => {
    const t = typeof r.log.firedAt === "number" ? r.log.firedAt : Date.parse(String(r.log.firedAt));
    return Number.isFinite(t) && t > inboxLastSeen;
  }).length;

  return (
    <div className="flex h-screen flex-col bg-zinc-950 text-zinc-100">
      {impersonating && (
        <div className="flex items-center gap-2 border-b border-amber-900/40 bg-amber-950/40 px-4 py-1.5 text-xs text-amber-200">
          <ShieldCheck className="size-3.5 text-amber-400" />
          <span>
            Viewing as <strong className="text-amber-100">{viewingUser?.name}</strong> — anything you change here applies to that user's view.
          </span>
          <Link to="/admin" className="ml-auto flex items-center gap-1 text-amber-300 hover:text-amber-100">
            <ArrowLeft className="size-3" /> Back to admin
          </Link>
        </div>
      )}

      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-zinc-800 bg-zinc-900/60 px-3 py-2 backdrop-blur sm:px-4 md:flex-nowrap">
        <Link to="/" className="flex items-baseline gap-2 text-zinc-100 hover:text-[var(--color-accent)]">
          <Activity className="size-4 text-[var(--color-accent)]" />
          <h1 className="text-sm font-semibold tracking-tight">US News Monitor</h1>
          {isAdminRoute && (
            <span className="rounded bg-amber-950/40 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--color-accent)] ring-1 ring-amber-900/40">
              Admin
            </span>
          )}
          {inUserDashboard && viewingUser && (
            <span className="hidden text-[11px] text-zinc-500 sm:inline">· {viewingUser.name}</span>
          )}
        </Link>

        {inUserDashboard && (
          <nav className="order-3 -mx-1 flex items-center gap-0.5 overflow-x-auto text-sm md:order-none md:mx-2">
            {[
              { to: userBase, end: true, icon: Activity, label: "Feed", badge: 0 },
              { to: `${userBase}/inbox`, icon: InboxIcon, label: "Inbox", badge: inboxUnread },
              { to: `${userBase}/sources`, icon: Layers, label: "Sources", badge: 0 },
              { to: `${userBase}/alerts`, icon: Bell, label: "Alerts", badge: 0 },
              { to: `${userBase}/search`, icon: SearchIcon, label: "Search", badge: 0 },
            ].map(({ to, end, icon: Icon, label, badge }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    "relative flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs transition",
                    isActive
                      ? "bg-zinc-800/80 text-zinc-100"
                      : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                  )
                }
                title={label}
              >
                <Icon className="size-3.5" />
                <span className="hidden sm:inline">{label}</span>
                {badge > 0 && (
                  <span className="rounded-full bg-[var(--color-accent)] px-1.5 py-0 font-mono text-[9px] font-bold text-zinc-950">
                    {badge}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
        )}

        <div className="ml-auto flex items-center gap-2 text-[11px] text-zinc-400">
          <UserSwitcher />
          {meIsAdmin && !isAdminRoute && (
            <Link
              to="/admin"
              className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-xs text-zinc-300 hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
              title="Admin dashboard"
            >
              <UsersIcon className="size-3" />
              <span className="hidden lg:inline">Admin</span>
            </Link>
          )}
          {inUserDashboard && (
            <>
              <div className="hidden sm:block">
                <SearchBar />
              </div>
              <span className="mx-1 hidden text-zinc-700 md:inline">·</span>
              <span
                className="hidden items-center gap-1 md:flex"
                title={stats?.aiEnabled ? "Claude CLI scoring active" : "AI scoring off"}
              >
                <Circle
                  className={cn("size-2 fill-current", stats?.aiEnabled ? "text-[var(--color-bull)]" : "text-zinc-600")}
                />
                <Sparkles className="size-3" />
                <span>AI {stats?.aiEnabled ? "on" : "off"}</span>
              </span>
              <span className="hidden text-zinc-700 md:inline">·</span>
              <span className="font-mono text-zinc-300" title={`${formatNumber(stats?.tickers)} tickers · ${pluralize(stats?.articles, "item")}`}>
                {pluralize(stats?.articles, "item")}
              </span>
              <button
                onClick={pollNow}
                className="ml-1 flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-300 hover:border-zinc-700 hover:text-[var(--color-accent)]"
                title="Poll all sources now"
              >
                <RefreshCw className="size-3" />
              </button>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 overflow-hidden">
        <Outlet />
      </main>
    </div>
  );
}
