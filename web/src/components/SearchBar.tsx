import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";

export default function SearchBar() {
  const [params] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const nav = useNavigate();

  // Keep input in sync when navigating between search queries
  useEffect(() => {
    setQ(params.get("q") ?? "");
  }, [params]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = q.trim();
    if (!v) return;
    nav(`/search?q=${encodeURIComponent(v)}`);
  }

  return (
    <form onSubmit={submit} className="relative flex items-center">
      <Search className="pointer-events-none absolute left-2.5 size-3.5 text-zinc-500" />
      <input
        data-search-input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search articles…"
        className="w-56 rounded-md border border-zinc-800 bg-zinc-950 py-1.5 pl-8 pr-10 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-[var(--color-accent)] focus:outline-none"
      />
      <kbd className="pointer-events-none absolute right-2 hidden rounded border border-zinc-800 bg-zinc-900 px-1.5 text-[10px] font-mono text-zinc-500 sm:inline">
        /
      </kbd>
    </form>
  );
}
