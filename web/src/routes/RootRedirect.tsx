import { useEffect } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api, getCurrentUserId } from "@/lib/api";

/**
 * Smart redirect for "/":
 *  - If a current user is selected in localStorage, navigate to /u/<their-slug>
 *  - Otherwise go to /admin (which itself will offer to create the first user)
 */
export default function RootRedirect() {
  const nav = useNavigate();
  const currentId = getCurrentUserId();

  const { data: users, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: api.listUsers,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (isLoading || !users) return;
    if (users.length === 0) {
      nav("/admin", { replace: true });
      return;
    }
    const selected = users.find((u) => u.id === currentId);
    const target = selected ?? users.find((u) => u.role === "admin") ?? users[0]!;
    nav(`/u/${target.slug}`, { replace: true });
  }, [users, isLoading, currentId, nav]);

  if (isLoading || !users) {
    return <div className="p-12 text-center text-sm text-zinc-500">Loading…</div>;
  }
  return <Navigate to="/admin" replace />;
}
