import { Hono } from "hono";
import { z } from "zod";
import { count, desc, eq } from "drizzle-orm";
import { db, generateUniqueSlug } from "../db/client.js";
import { alerts, customSources, userWatchlist, users } from "../db/schema.js";
import { currentUser, requireAdmin } from "../lib/auth.js";

export const usersRoute = new Hono();

// Anyone can read the user list (the frontend uses this for the switcher).
// For prod-exposed deployments, gate with admin check.
usersRoute.get("/", async (c) => {
  const rows = await db.select().from(users).orderBy(desc(users.role), users.id);
  const enriched = [];
  for (const u of rows) {
    const [w] = await db
      .select({ n: count() })
      .from(userWatchlist)
      .where(eq(userWatchlist.userId, u.id));
    const [a] = await db
      .select({ n: count() })
      .from(alerts)
      .where(eq(alerts.userId, u.id));
    const [s] = await db
      .select({ n: count() })
      .from(customSources)
      .where(eq(customSources.userId, u.id));
    enriched.push({
      ...u,
      tickerCount: w?.n ?? 0,
      alertCount: a?.n ?? 0,
      customSourceCount: s?.n ?? 0,
    });
  }
  return c.json(enriched);
});

usersRoute.get("/me", async (c) => {
  const u = await currentUser(c);
  if (!u) return c.json({ user: null }, 200);
  return c.json({ user: u });
});

usersRoute.get("/by-slug/:slug", async (c) => {
  const slug = c.req.param("slug");
  const rows = await db.select().from(users).where(eq(users.slug, slug)).limit(1);
  if (!rows[0]) return c.json({ error: "not found" }, 404);
  return c.json(rows[0]);
});

const createSchema = z.object({
  name: z.string().min(1).max(80),
  email: z.string().email().optional().or(z.literal("")),
  role: z.enum(["admin", "user"]).default("user"),
});

usersRoute.post("/", async (c) => {
  // First user can self-create (bootstrap). After that require admin.
  const existing = (await db.select({ n: count() }).from(users))[0]?.n ?? 0;
  if (existing > 0) {
    try {
      await requireAdmin(c);
    } catch (e: any) {
      return c.json({ error: "admin only" }, e.status ?? 403);
    }
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid", detail: parsed.error.flatten() }, 400);

  const { name, email, role } = parsed.data;
  const slug = generateUniqueSlug(name);
  const inserted = await db
    .insert(users)
    .values({ slug, name, email: email || null, role })
    .returning();
  return c.json(inserted[0], 201);
});

const updateSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  email: z.string().email().optional().or(z.literal("")),
  role: z.enum(["admin", "user"]).optional(),
});

usersRoute.patch("/:id", async (c) => {
  try {
    await requireAdmin(c);
  } catch (e: any) {
    return c.json({ error: "admin only" }, e.status ?? 403);
  }
  const id = parseInt(c.req.param("id"), 10);
  const body = await c.req.json().catch(() => ({}));
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: "invalid" }, 400);
  await db
    .update(users)
    .set({
      ...parsed.data,
      email: parsed.data.email === "" ? null : parsed.data.email,
    })
    .where(eq(users.id, id));
  return c.json({ ok: true });
});

usersRoute.delete("/:id", async (c) => {
  try {
    await requireAdmin(c);
  } catch (e: any) {
    return c.json({ error: "admin only" }, e.status ?? 403);
  }
  const id = parseInt(c.req.param("id"), 10);
  // Prevent deleting the last admin
  const remainingAdmins = (await db
    .select({ n: count() })
    .from(users)
    .where(eq(users.role, "admin")))[0]?.n ?? 0;
  const target = (await db.select().from(users).where(eq(users.id, id)).limit(1))[0];
  if (target && target.role === "admin" && remainingAdmins <= 1) {
    return c.json({ error: "cannot delete the only admin" }, 400);
  }
  await db.delete(users).where(eq(users.id, id));
  return c.json({ ok: true });
});

// Starter packs — admin can populate a new user's watchlist quickly
const STARTER_PACKS: Record<string, { label: string; icon: string; symbols: string[] }> = {
  "big-tech": {
    label: "Big Tech",
    icon: "🏛️",
    symbols: ["AAPL", "MSFT", "GOOGL", "AMZN", "META"],
  },
  "ai-semis": {
    label: "AI & Semiconductors",
    icon: "🤖",
    symbols: ["NVDA", "AMD", "AVGO", "ASML", "TSM", "MU"],
  },
  "us-banks": {
    label: "US Banks",
    icon: "🏦",
    symbols: ["JPM", "BAC", "WFC", "GS", "MS", "C"],
  },
  "mag-7": {
    label: "Magnificent 7",
    icon: "⭐",
    symbols: ["AAPL", "MSFT", "GOOGL", "AMZN", "META", "NVDA", "TSLA"],
  },
  "energy": {
    label: "Energy Majors",
    icon: "⛽",
    symbols: ["XOM", "CVX", "COP", "SLB", "OXY"],
  },
  "healthcare": {
    label: "Healthcare & Pharma",
    icon: "🏥",
    symbols: ["JNJ", "LLY", "PFE", "MRK", "ABBV", "UNH"],
  },
};

usersRoute.get("/starter-packs", (c) => {
  return c.json(
    Object.entries(STARTER_PACKS).map(([id, p]) => ({
      id,
      label: p.label,
      icon: p.icon,
      symbols: p.symbols,
    }))
  );
});
