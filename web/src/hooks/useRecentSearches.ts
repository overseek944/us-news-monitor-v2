import { useCallback, useEffect, useState } from "react";

const KEY = "usnm.recent-searches";
const MAX = 8;

export function useRecentSearches() {
  const [recents, setRecents] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem(KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((s) => typeof s === "string") : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(recents));
    } catch {
      // ignore
    }
  }, [recents]);

  const record = useCallback((q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setRecents((cur) => {
      const lc = trimmed.toLowerCase();
      const without = cur.filter((s) => s.toLowerCase() !== lc);
      return [trimmed, ...without].slice(0, MAX);
    });
  }, []);

  const clear = useCallback(() => setRecents([]), []);
  const remove = useCallback((q: string) => {
    setRecents((cur) => cur.filter((s) => s !== q));
  }, []);

  return { recents, record, clear, remove };
}
