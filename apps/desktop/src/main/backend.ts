import { app, safeStorage, shell } from "electron";
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Logger } from "@sid/shared";
import type { AuthStatus, DataQuery, DataResult } from "@sid/validation";

/**
 * Supabase access lives only in the main process. The renderer never sees keys or tokens; it asks for named,
 * schema-validated queries over IPC. The session is encrypted with Windows DPAPI (Electron safeStorage).
 * The project URL and publishable key come from apps/desktop/.env.local at build time (not committed).
 */
const URL_ = import.meta.env.MAIN_VITE_SUPABASE_URL;
const KEY = import.meta.env.MAIN_VITE_SUPABASE_PUBLISHABLE_KEY;

const sessionDir = () => join(app.getPath("userData"), "session");
const sessionFile = (key: string) => join(sessionDir(), `${key.replace(/[^a-z0-9-]/gi, "_")}.bin`);

const encryptedStorage = {
  getItem(key: string): string | null {
    const f = sessionFile(key);
    if (!existsSync(f) || !safeStorage.isEncryptionAvailable()) return null;
    try {
      return safeStorage.decryptString(readFileSync(f));
    } catch {
      return null;
    }
  },
  setItem(key: string, value: string): void {
    if (!safeStorage.isEncryptionAvailable()) return; // never store a session unencrypted
    mkdirSync(sessionDir(), { recursive: true });
    writeFileSync(sessionFile(key), safeStorage.encryptString(value));
  },
  removeItem(key: string): void {
    rmSync(sessionFile(key), { force: true });
  },
};

let client: SupabaseClient | null = null;
function db(): SupabaseClient {
  if (!URL_ || !KEY) throw new Error("Backend is not configured");
  client ??= createClient(URL_, KEY, {
    auth: { storage: encryptedStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

export async function authStatus(): Promise<AuthStatus> {
  if (!URL_ || !KEY) return { configured: false, signedIn: false, email: null };
  const { data } = await db().auth.getSession();
  return { configured: true, signedIn: Boolean(data.session), email: data.session?.user.email ?? null };
}

export async function signIn(email: string, password: string, log: Logger): Promise<AuthStatus> {
  const { error } = await db().auth.signInWithPassword({ email, password });
  if (error) {
    log.warn("sign-in failed", { reason: error.message });
    throw new Error("Sign-in failed. Check the email and password.");
  }
  return authStatus();
}

export async function signOut(): Promise<AuthStatus> {
  await db().auth.signOut();
  return authStatus();
}

const STAGES = { emerging: ["emerging", "early"], early: ["early"], established: ["established"] } as const;

/** Runs one of the allow-listed read queries. Everything goes through RLS as the signed-in owner. */
export async function runQuery(q: DataQuery): Promise<DataResult> {
  const d = db();
  const limit = "limit" in q && q.limit ? q.limit : 100;
  const fail = (what: string, error: { message: string } | null) => {
    if (error) throw new Error(`${what}: ${error.message}`);
  };

  switch (q.view) {
    case "items": {
      let r = d.from("v_trending_items").select("*");
      if (q.platform) r = r.eq("platform_id", q.platform);
      if (q.contentTypes?.length) r = r.in("content_type", q.contentTypes);
      if (q.stage) r = r.in("stage", [...STAGES[q.stage]]);
      if (q.genre) r = r.eq("genre_slug", q.genre);
      if (q.search) r = r.ilike("title", `%${q.search.replace(/[%_\\]/g, (m) => `\\${m}`)}%`);
      const { data, error } = await r.order("score", { ascending: false }).limit(limit);
      fail("items", error);
      return { view: "items", rows: data ?? [] };
    }
    case "creators": {
      let r = d.from("v_rising_creators").select("*");
      if (q.platform) r = r.eq("platform_id", q.platform);
      const { data, error } = await r.order("avg_score", { ascending: false }).gte("items", 1).limit(limit);
      fail("creators", error);
      return { view: "creators", rows: data ?? [] };
    }
    case "topics": {
      let r = d.from("v_topics_latest").select("*");
      if (q.platform) r = r.eq("platform_id", q.platform);
      if (q.stage) r = r.in("stage", [...STAGES[q.stage]]);
      const { data, error } = await r.order("score", { ascending: false }).limit(limit);
      fail("topics", error);
      return { view: "topics", rows: data ?? [] };
    }
    case "genres": {
      const { data, error } = await d.from("genre_popularity_latest").select("*").order("popularity_score", { ascending: false });
      fail("genres", error);
      return { view: "genres", rows: data ?? [] };
    }
    case "own": {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const [accounts, history, content] = await Promise.all([
        d.from("v_own_accounts").select("*"),
        d.from("v_own_account_history").select("*").gte("observed_at", since).order("observed_at"),
        d.from("v_own_content").select("*").order("views", { ascending: false, nullsFirst: false }).limit(100),
      ]);
      fail("own accounts", accounts.error);
      fail("own history", history.error);
      fail("own content", content.error);
      return { view: "own", accounts: accounts.data ?? [], history: history.data ?? [], content: content.data ?? [] };
    }
    case "status": {
      const [jobs, counts, budget] = await Promise.all([
        d.from("v_job_status").select("*"),
        d.from("v_platform_counts").select("*"),
        d.rpc("budget_status"),
      ]);
      fail("jobs", jobs.error);
      fail("counts", counts.error);
      fail("budget", budget.error);
      return { view: "status", jobs: jobs.data ?? [], counts: counts.data ?? [], budget: budget.data ?? [] };
    }
  }
}

/** Asks the backend for a one-time TikTok sign-in link (owner token required) and opens it in the browser. */
export async function connectTikTok(): Promise<{ opened: boolean }> {
  const { data } = await db().auth.getSession();
  if (!data.session || !URL_ || !KEY) throw new Error("Not signed in");
  const res = await fetch(`${URL_}/functions/v1/tiktok-oauth`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: KEY },
  });
  if (!res.ok) throw new Error(`TikTok connect failed (HTTP ${res.status})`);
  const { url } = (await res.json()) as { url?: string };
  if (typeof url !== "string" || !url.startsWith("https://www.tiktok.com/v2/auth/authorize/")) throw new Error("Unexpected sign-in URL");
  await shell.openExternal(url);
  return { opened: true };
}
