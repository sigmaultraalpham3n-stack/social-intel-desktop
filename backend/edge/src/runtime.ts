import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createLogger, type Logger } from "@sid/shared";

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

export const env = (name: string): string | undefined => Deno.env.get(name);
export const serve = (h: (req: Request) => Promise<Response>) => Deno.serve(h);

export function serviceClient(): SupabaseClient {
  const url = env("SUPABASE_URL");
  const key = env("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase service credentials missing from function environment");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export const logger = (scope: string): Logger => createLogger(scope);

/** Constant-time string comparison for the scheduler secret. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Allowed callers: the scheduler (x-cron-secret header) or the signed-in owner (manual refresh from the desktop app).
 * Returns the trigger type, or null if the caller is not allowed.
 */
export async function authorize(req: Request, db: SupabaseClient): Promise<"schedule" | "manual" | null> {
  const cronSecret = env("CRON_SECRET");
  const given = req.headers.get("x-cron-secret");
  if (cronSecret && given && safeEqual(given, cronSecret)) return "schedule";
  const auth = req.headers.get("authorization");
  if (auth?.startsWith("Bearer ")) {
    const { data, error } = await db.auth.getUser(auth.slice(7));
    if (error || !data.user) return null;
    const { data: owner } = await db.schema("public").rpc("svc_is_owner", { p_user_id: data.user.id });
    return owner === true ? "manual" : null;
  }
  return null;
}

export type PersonRole = "owner" | "co_owner" | "member" | "pending";
export interface Caller { userId: string; email: string | null; role: PersonRole }

/**
 * The signed-in person behind a request (any role, including "pending" for a login that asked for access and
 * hasn't been approved yet), or null for no or a bad token. Callers decide what each role may do.
 */
export async function caller(req: Request, db: SupabaseClient): Promise<Caller | null> {
  const auth = req.headers.get("authorization");
  if (!auth?.startsWith("Bearer ")) return null;
  const { data, error } = await db.auth.getUser(auth.slice(7));
  if (error || !data.user) return null;
  const { data: role, error: e2 } = await db.rpc("svc_user_role", { p_user_id: data.user.id });
  if (e2) {
    // Before migration 000026 is deployed: fall back to the owner check.
    const { data: owner } = await db.rpc("svc_is_owner", { p_user_id: data.user.id });
    return owner === true ? { userId: data.user.id, email: data.user.email ?? null, role: "owner" } : null;
  }
  if (role !== "owner" && role !== "co_owner" && role !== "member" && role !== "pending") return null;
  return { userId: data.user.id, email: data.user.email ?? null, role };
}

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * Downtime (migration 20261215140000): the pause covering any of `features` (or the whole app), or null. Used by the
 * account-linking and feedback functions so a paused flow is refused here too, even from an older copy of the app.
 * Owner and co-owners pass `admin` true and are never refused. If the check itself fails, nothing is treated as paused.
 */
export async function downtimePause(db: SupabaseClient, features: string[], admin = false): Promise<{ feature: string; note: string | null } | null> {
  if (admin) return null;
  const { data, error } = await db.rpc("downtime_status");
  if (error || !data || typeof data !== "object") return null;
  const paused = (data as { paused?: { feature?: unknown; note?: unknown }[] }).paused ?? [];
  const hit = paused.find((p) => typeof p.feature === "string" && (p.feature === "all" || features.includes(p.feature)));
  return hit ? { feature: String(hit.feature), note: typeof hit.note === "string" ? hit.note : null } : null;
}

/** The words shown when a paused flow is refused. */
export const pausedMessage = (what: string, note: string | null) =>
  `${what} is being fixed right now and is paused for a moment. Please try again later.${note ? ` Note: ${note}` : ""}`;
