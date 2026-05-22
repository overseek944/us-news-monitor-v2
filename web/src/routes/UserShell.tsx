import { useEffect } from "react";
import { Outlet, Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, setCurrentUserId } from "@/lib/api";
import { UserX } from "lucide-react";

/**
 * URL-driven user identity.
 *
 * `/u/sarah/*` mounts this shell. It looks the user up by slug, sets the
 * X-User-Id (via localStorage), invalidates queries so child pages refetch
 * scoped to this user, then renders the nested route via <Outlet />.
 */
export default function UserShell() {
  const { slug = "" } = useParams<{ slug: string }>();
  const qc = useQueryClient();

  const { data: user, isLoading, error } = useQuery({
    queryKey: ["user-by-slug", slug],
    queryFn: () => api.userBySlug(slug),
    enabled: !!slug,
    retry: false,
  });

  useEffect(() => {
    if (user) {
      setCurrentUserId(user.id);
      qc.invalidateQueries({ queryKey: ["tickers"] });
      qc.invalidateQueries({ queryKey: ["feed"] });
      qc.invalidateQueries({ queryKey: ["stats"] });
      qc.invalidateQueries({ queryKey: ["source-labels"] });
      qc.invalidateQueries({ queryKey: ["custom-sources"] });
      qc.invalidateQueries({ queryKey: ["alerts"] });
      qc.invalidateQueries({ queryKey: ["builtin-sources"] });
      qc.invalidateQueries({ queryKey: ["feed-categories"] });
    }
  }, [user, qc]);

  if (isLoading) {
    return <div className="p-12 text-center text-sm text-zinc-500">Loading…</div>;
  }
  if (error || !user) {
    return (
      <div className="mx-auto max-w-md p-12 text-center">
        <UserX className="mx-auto size-10 text-zinc-700" />
        <h2 className="mt-3 text-base font-semibold text-zinc-200">User not found</h2>
        <p className="mt-1 text-xs text-zinc-500">
          No user exists at <code className="rounded bg-zinc-900 px-1.5 py-0.5">/u/{slug}</code>.
        </p>
        <Link
          to="/admin"
          className="mt-4 inline-block text-xs text-[var(--color-accent)] underline-offset-2 hover:underline"
        >
          Go to admin dashboard
        </Link>
      </div>
    );
  }

  return <Outlet />;
}
