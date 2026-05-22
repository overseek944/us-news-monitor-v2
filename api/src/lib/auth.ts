/**
 * Lightweight current-user resolver.
 *
 * Reads `X-User-Id` header (set by the React app from localStorage). Returns the
 * user record from DB. No password / session — designed for trusted internal use
 * (localhost or behind Cloudflare Access). For exposed deployments, layer real
 * auth on top.
 */
import type { Context } from "hono";
import { eq } from "drizzle-orm";
import { db } from "../db/client.js";
import { users, type User } from "../db/schema.js";

export async function currentUser(c: Context): Promise<User | null> {
  const idHeader = c.req.header("x-user-id");
  if (idHeader) {
    const id = parseInt(idHeader, 10);
    if (Number.isFinite(id)) {
      const rows = await db.select().from(users).where(eq(users.id, id)).limit(1);
      if (rows[0]) return rows[0];
    }
  }
  // Fallback: first admin user (lets the API work before frontend has selected a user)
  const fallback = await db
    .select()
    .from(users)
    .where(eq(users.role, "admin"))
    .limit(1);
  return fallback[0] ?? null;
}

export async function requireUser(c: Context): Promise<User> {
  const u = await currentUser(c);
  if (!u) throw new Error("no user resolved");
  return u;
}

export async function requireAdmin(c: Context): Promise<User> {
  const u = await currentUser(c);
  if (!u) throw new Error("no user resolved");
  if (u.role !== "admin") {
    const err = new Error("admin only");
    (err as any).status = 403;
    throw err;
  }
  return u;
}
