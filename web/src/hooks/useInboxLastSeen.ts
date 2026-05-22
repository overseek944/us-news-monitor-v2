import { useCallback, useEffect, useState } from "react";

/**
 * Tracks the last time the user opened their inbox panel, persisted to localStorage
 * per user-slug. Anything fired after this timestamp counts as "unread".
 */
export function useInboxLastSeen(slug: string | undefined): {
  lastSeen: number;
  markSeen: () => void;
} {
  const key = slug ? `usnm.inbox-lastseen.${slug}` : null;
  const [lastSeen, setLastSeen] = useState<number>(() => {
    if (!key || typeof window === "undefined") return 0;
    const raw = window.localStorage.getItem(key);
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) ? n : 0;
  });

  useEffect(() => {
    if (!key) return;
    const raw = window.localStorage.getItem(key);
    const n = raw ? parseInt(raw, 10) : 0;
    setLastSeen(Number.isFinite(n) ? n : 0);
  }, [key]);

  const markSeen = useCallback(() => {
    if (!key) return;
    const now = Date.now();
    window.localStorage.setItem(key, String(now));
    setLastSeen(now);
  }, [key]);

  return { lastSeen, markSeen };
}
