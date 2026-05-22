import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, getCurrentUserId, setCurrentUserId } from "@/lib/api";
import type { User } from "@/lib/types";

/**
 * Current-user hook.
 * - Reads `usnm.currentUserId` from localStorage.
 * - If none stored, picks the first admin user as the default and persists it.
 * - Exposes the current user and a `switchUser(id)` helper.
 */
export function useCurrentUser() {
  const qc = useQueryClient();

  const { data: users = [], isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: api.listUsers,
    refetchInterval: 60_000,
  });

  // If no user is selected yet, pick first admin (or first user) once users load.
  useEffect(() => {
    if (users.length === 0) return;
    const stored = getCurrentUserId();
    if (stored !== null && users.some((u) => u.id === stored)) return;
    const admin = users.find((u) => u.role === "admin") ?? users[0]!;
    setCurrentUserId(admin.id);
    qc.invalidateQueries();
  }, [users, qc]);

  const currentId = getCurrentUserId();
  const current: User | null = users.find((u) => u.id === currentId) ?? null;

  function switchUser(id: number) {
    setCurrentUserId(id);
    // Invalidate everything so the new user's view loads fresh
    qc.invalidateQueries();
  }

  return { users, current, switchUser, isLoading };
}
