import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check, ChevronDown, ShieldCheck, UserPlus, User as UserIcon } from "lucide-react";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { cn } from "@/lib/utils";

export default function UserSwitcher() {
  const { users, current } = useCurrentUser();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  if (!current) return null;
  const isAdmin = current.role === "admin";

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-md border border-zinc-800 bg-zinc-950 px-2 py-1 text-xs text-zinc-200 hover:border-zinc-700"
        title={`Signed in as ${current.name} (${current.role})`}
      >
        {isAdmin ? (
          <ShieldCheck className="size-3 text-[var(--color-accent)]" />
        ) : (
          <UserIcon className="size-3" />
        )}
        <span className="max-w-[120px] truncate">{current.name}</span>
        {isAdmin && <ChevronDown className={cn("size-3 transition", open && "rotate-180")} />}
      </button>

      {open && isAdmin && (
        <div className="absolute right-0 top-full z-40 mt-1 min-w-[260px] rounded-md border border-zinc-700 bg-zinc-900 py-1 shadow-2xl">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Open a user's dashboard
          </div>
          {users.map((u) => (
            <button
              key={u.id}
              onClick={() => {
                nav(`/u/${u.slug}`);
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs transition",
                u.id === current.id
                  ? "bg-zinc-800 text-[var(--color-accent)]"
                  : "text-zinc-300 hover:bg-zinc-800"
              )}
            >
              {u.role === "admin" ? (
                <ShieldCheck className="size-3 text-amber-400" />
              ) : (
                <UserIcon className="size-3 text-zinc-500" />
              )}
              <div className="flex-1 truncate">
                <div className="font-medium text-zinc-100">{u.name}</div>
                <div className="text-[10px] text-zinc-500 font-mono">/u/{u.slug}</div>
              </div>
              <span className="text-[10px] text-zinc-600">
                {u.tickerCount ?? 0} {u.tickerCount === 1 ? "stock" : "stocks"}
              </span>
              {u.id === current.id && <Check className="size-3" />}
            </button>
          ))}
          <div className="border-t border-zinc-800 px-1 pt-1">
            <Link
              to="/admin"
              onClick={() => setOpen(false)}
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <UserPlus className="size-3" />
              Admin dashboard — manage users
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
