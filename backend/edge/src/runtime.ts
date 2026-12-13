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

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
