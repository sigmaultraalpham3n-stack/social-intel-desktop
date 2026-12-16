import { app, safeStorage, shell } from "electron";
import { existsSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Logger } from "@sid/shared";
import { accountKey, parseAccountInput, type TrackablePlatform } from "@sid/shared";
import { ALERT_KINDS, type AlertKind, type FeedbackKind, type FeedbackResult, type TrackedAddResult, type AuthStatus, type BudgetCap, type DataQuery, type DataResult, type JobSchedule, type Row, type SavedEntityType, type ScheduledJob, type UserRole, type PersonRole, type AccessRequest, type ViewerSummary, type ViewerDetails, type CloudLifetime, type UsageDay, type DiscoverResetInfo, type DiscoverResetResult, retentionPoints, type MyProfile, type ProfileActResult, type IpcRequest } from "@sid/validation";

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
export function db(): SupabaseClient {
  if (!URL_ || !KEY) throw new Error("Backend is not configured");
  client ??= createClient(URL_, KEY, {
    auth: { storage: encryptedStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  return client;
}

export async function authStatus(): Promise<AuthStatus> {
  if (!URL_ || !KEY) return { configured: false, signedIn: false, email: null, role: null };
  const { data } = await db().auth.getSession();
  if (!data.session) return { configured: true, signedIn: false, email: null, role: null };
  return { configured: true, signedIn: true, email: data.session.user.email ?? null, role: await currentRole() };
}

let roleCache: { userId: string; role: UserRole } | null = null;

/**
 * The signed-in account's role (migration 000021). Only used to hide controls: the database enforces it.
 * Before that migration is deployed there is only the owner, so a missing function means "owner".
 */
export async function currentRole(): Promise<UserRole | null> {
  const { data } = await db().auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  if (roleCache?.userId === userId) return roleCache.role;
  const { data: r, error } = await db().rpc("my_role");
  if (error) return /could not find the function|does not exist/i.test(error.message) ? "owner" : "none";
  const role: UserRole = r === "owner" || r === "co_owner" || r === "viewer" || r === "pending" ? r : "none";
  // A waiting login is checked again each time, so approval shows up without signing out.
  if (role !== "pending") roleCache = { userId, role };
  return role;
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
  roleCache = null;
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
      const [accounts, history, content, link] = await Promise.all([
        d.from("v_own_accounts").select("*"),
        d.from("v_own_account_history").select("*").gte("observed_at", since).order("observed_at"),
        d.from("v_own_content").select("*").order("views", { ascending: false, nullsFirst: false }).limit(100),
        d.from("performance_links").select("youtube_handle, youtube_error").maybeSingle(),
      ]);
      fail("own accounts", accounts.error);
      fail("own history", history.error);
      fail("own content", content.error);
      // performance_links arrives with migration 000026: before that, no link info.
      const l = (link.error ? null : link.data) as Row | null;
      return {
        view: "own", accounts: accounts.data ?? [], history: history.data ?? [], content: content.data ?? [],
        link: { youtubeHandle: strOrNull(l?.["youtube_handle"]), youtubeError: strOrNull(l?.["youtube_error"]) },
      };
    }
    case "own_video": {
      const [hist, va] = await Promise.all([
        d.from("v_own_video_history").select("observed_at, views, likes, comments, shares").eq("item_id", q.itemId).order("observed_at").limit(1000),
        d.from("own_video_analytics").select("retention, retention_at").eq("item_id", q.itemId).maybeSingle(),
      ]);
      fail("video history", hist.error);
      // own_video_analytics arrives with migration 20261215000101: before that, no retention curve.
      const a = (va.error ? null : va.data) as Row | null;
      return { view: "own_video", history: hist.data ?? [], retention: retentionPoints(a?.["retention"]), retentionAt: strOrNull(a?.["retention_at"]) };
    }
    case "item_history": {
      const since = new Date(Date.now() - 14 * 86400_000).toISOString();
      const [scores, obs] = await Promise.all([
        d.from("item_scores").select("computed_at, score, stage, velocity, confidence").eq("item_id", q.itemId)
          .gte("computed_at", since).order("computed_at").limit(1000),
        d.from("content_observations").select("observed_at, views, likes, comments, live_viewers").eq("item_id", q.itemId)
          .gte("observed_at", since).order("observed_at").limit(1000),
      ]);
      fail("item scores", scores.error);
      fail("item observations", obs.error);
      return { view: "item_history", scores: scores.data ?? [], observations: obs.data ?? [] };
    }
    case "topic_history": {
      const since = new Date(Date.now() - 30 * 86400_000).toISOString();
      const { data, error } = await d.from("topic_observations").select("observed_at, score, stage, source_count")
        .eq("topic_id", q.topicId).gte("observed_at", since).order("observed_at").limit(1000);
      fail("topic history", error);
      return { view: "topic_history", rows: data ?? [] };
    }
    case "saved": {
      const { data, error } = await d.from("v_saved").select("*").order("created_at", { ascending: false }).limit(500);
      fail("saved", error);
      return { view: "saved", rows: data ?? [] };
    }
    case "alerts": {
      const [list, unread] = await Promise.all([
        d.from("alerts").select("id, rule_kind, entity_type, entity_id, importance, title, body, created_at, read_at")
          .order("created_at", { ascending: false }).limit(limit),
        d.from("alerts").select("id", { count: "exact", head: true }).is("read_at", null),
      ]);
      fail("alerts", list.error);
      fail("unread alerts", unread.error);
      return { view: "alerts", rows: list.data ?? [], unread: unread.count ?? 0 };
    }
    case "tracked": {
      const [accounts, items, highlights] = await Promise.all([
        d.from("v_tracked_accounts").select("*").order("added_at"),
        d.from("v_tracked_items").select("*").order("published_at", { ascending: false, nullsFirst: false }).limit(500),
        d.from("v_highlights").select("*").eq("tracked", true).order("rank").limit(500),
      ]);
      // Before migration 000022 is deployed the views don't exist: show the empty page instead of an error.
      if (accounts.error && /does not exist|could not find/i.test(accounts.error.message)) return { view: "tracked", accounts: [], items: [], highlights: [], history: [] };
      fail("tracked accounts", accounts.error);
      fail("tracked items", items.error);
      fail("tracked highlights", highlights.error);
      const creatorIds = (accounts.data ?? []).map((a: Row) => a["creator_id"]).filter((x): x is string => typeof x === "string");
      let history: Row[] = [];
      if (creatorIds.length) {
        const since = new Date(Date.now() - 30 * 86400_000).toISOString();
        const h = await d.from("creator_observations").select("creator_id, observed_at, followers, total_views")
          .in("creator_id", creatorIds).gte("observed_at", since).order("observed_at").limit(5000);
        fail("tracked history", h.error);
        history = h.data ?? [];
      }
      return { view: "tracked", accounts: accounts.data ?? [], items: items.data ?? [], highlights: highlights.data ?? [], history };
    }
    case "highlights": {
      let r = d.from("v_highlights").select("*");
      if (q.platform) r = r.eq("platform_id", q.platform);
      if (q.trackedOnly) r = r.eq("tracked", true);
      const { data, error } = await r.order("computed_at", { ascending: false }).order("rank").limit(q.limit ?? 400);
      if (error && /does not exist|could not find/i.test(error.message)) return { view: "highlights", rows: [] };
      fail("highlights", error);
      return { view: "highlights", rows: data ?? [] };
    }
    case "status": {
      // All four at once (the flags used to wait for the others). Data-quality flags are optional: the view arrives with
      // migration 000016, so a missing view means "no flags yet".
      const [jobs, counts, budget, flags] = await Promise.all([
        d.from("v_job_status").select("*"),
        d.from("v_platform_counts").select("*"),
        d.rpc("budget_status"),
        d.from("v_data_quality").select("*").order("created_at", { ascending: false }).limit(100),
      ]);
      fail("jobs", jobs.error);
      fail("counts", counts.error);
      fail("budget", budget.error);
      return { view: "status", jobs: jobs.data ?? [], counts: counts.data ?? [], budget: budget.data ?? [], flags: flags.error ? [] : (flags.data ?? []) };
    }
  }
}

/** Asks the backend for a one-time Google sign-in link (YouTube Analytics, read-only) and opens it in the browser. */
export async function connectYouTube(): Promise<{ opened: boolean }> {
  const { data } = await db().auth.getSession();
  if (!data.session || !URL_ || !KEY) throw new Error("Not signed in");
  const res = await fetch(`${URL_}/functions/v1/google-oauth`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: KEY },
  });
  if (res.status === 404) throw new Error("Needs the latest backend update (run the deploy step).");
  if (res.status === 503) {
    // Downtime pauses come back as 503 with their own words; otherwise Google isn't set up yet.
    const out = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(out.error && /being fixed/.test(out.error) ? out.error : "YouTube Analytics sign-in isn't switched on yet. The owner needs to finish the Google setup step.");
  }
  if (!res.ok) throw new Error(`YouTube connect failed (HTTP ${res.status})`);
  const { url } = (await res.json()) as { url?: string };
  if (typeof url !== "string" || !url.startsWith("https://accounts.google.com/o/oauth2/v2/auth?")) throw new Error("Unexpected sign-in URL");
  await shell.openExternal(url);
  return { opened: true };
}

/** Asks the backend for a one-time TikTok sign-in link (signed-in, approved person) and opens it in the browser. */
export async function connectTikTok(): Promise<{ opened: boolean }> {
  const { data } = await db().auth.getSession();
  if (!data.session || !URL_ || !KEY) throw new Error("Not signed in");
  const res = await fetch(`${URL_}/functions/v1/tiktok-oauth`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: KEY },
  });
  if (!res.ok) {
    const out = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(out.error && /being fixed/.test(out.error) ? out.error : `TikTok connect failed (HTTP ${res.status})`);
  }
  const { url } = (await res.json()) as { url?: string };
  if (typeof url !== "string" || !url.startsWith("https://www.tiktok.com/v2/auth/authorize/")) throw new Error("Unexpected sign-in URL");
  await shell.openExternal(url);
  return { opened: true };
}

/** Saves or un-saves an item, topic or creator for the signed-in owner (RLS applies). */
export async function setSaved(entityType: SavedEntityType, entityId: string, saved: boolean): Promise<{ saved: boolean }> {
  const t = db().from("saved_items");
  const { error } = saved
    ? await t.upsert({ entity_type: entityType, entity_id: entityId }, { onConflict: "owner_id,entity_type,entity_id", ignoreDuplicates: true })
    : await t.delete().eq("entity_type", entityType).eq("entity_id", entityId);
  if (error) throw new Error(`saved: ${error.message}`);
  return { saved };
}

/** Keys like "item:<uuid>" for every saved thing, so lists can show filled stars. */
export async function savedIds(): Promise<string[]> {
  const { data, error } = await db().from("saved_items").select("entity_type, entity_id").limit(1000);
  if (error) throw new Error(`saved ids: ${error.message}`);
  return (data ?? []).map((r: Row) => `${String(r["entity_type"])}:${String(r["entity_id"])}`);
}

export async function markAlertsRead(ids?: number[]): Promise<{ updated: number }> {
  let r = db().from("alerts").update({ read_at: new Date().toISOString() }, { count: "exact" }).is("read_at", null);
  if (ids?.length) r = r.in("id", ids);
  const { error, count } = await r;
  if (error) throw new Error(`alerts: ${error.message}`);
  return { updated: count ?? 0 };
}

/** Alerts not yet shown as a desktop notification; marks them delivered so each pops up once. */
export async function takeUndeliveredAlerts(): Promise<Row[]> {
  const d = db();
  const { data, error } = await d.from("alerts").select("id, title, body, importance, entity_type, entity_id")
    .is("delivered_at", null).order("created_at", { ascending: false }).limit(20);
  if (error) throw new Error(`alerts: ${error.message}`);
  const rows = data ?? [];
  if (rows.length) {
    const { error: e2 } = await d.from("alerts").update({ delivered_at: new Date().toISOString() }).in("id", rows.map((r: Row) => r["id"] as number));
    if (e2) throw new Error(`alerts delivered: ${e2.message}`);
  }
  return rows;
}

export async function alertRules(): Promise<Record<AlertKind, boolean>> {
  const { data, error } = await db().from("notification_rules").select("kind, enabled").in("kind", [...ALERT_KINDS]);
  if (error) throw new Error(`rules: ${error.message}`);
  const out = Object.fromEntries(ALERT_KINDS.map((k) => [k, true])) as Record<AlertKind, boolean>;
  for (const r of data ?? []) if (r.enabled === false) out[r.kind as AlertKind] = false;
  return out;
}

export async function setAlertRule(kind: AlertKind, enabled: boolean): Promise<Record<AlertKind, boolean>> {
  const t = db().from("notification_rules");
  const { data, error } = await t.select("id").eq("kind", kind);
  if (error) throw new Error(`rules: ${error.message}`);
  const { error: e2 } = data?.length
    ? await t.update({ enabled }).eq("kind", kind)
    : await t.insert({ kind, enabled });
  if (e2) throw new Error(`rules: ${e2.message}`);
  return alertRules();
}

/** Last Discover reset, for the owner / co-owner Settings card. Null for members or before the backend has 20261215031000. */
export async function discoverResetInfo(): Promise<DiscoverResetInfo | null> {
  const { data, error } = await db().rpc("discover_reset_info");
  if (error) {
    if (/could not find|does not exist/i.test(error.message)) return null;
    throw new Error(`reset info: ${error.message}`);
  }
  const v = data as { at?: unknown; by?: unknown; items?: unknown; topics?: unknown } | null;
  if (!v || typeof v.at !== "string") return null;
  return { at: v.at, by: typeof v.by === "string" ? v.by : null, items: typeof v.items === "number" ? v.items : null, topics: typeof v.topics === "number" ? v.topics : null };
}

/** Wipes the Discover tabs and starts a fresh collection (public.reset_discover checks owner / co-owner). */
export async function resetDiscover(): Promise<DiscoverResetResult> {
  const { data, error } = await db().rpc("reset_discover");
  if (error) {
    if (/could not find|does not exist/i.test(error.message)) throw new Error("The cloud backend needs updating before Reset works (deploy the backend first).");
    throw new Error(error.message);
  }
  const v = data as { at: string; items: number; topics: number; collecting: boolean };
  return { at: v.at, items: v.items, topics: v.topics, collecting: v.collecting };
}

/** The cloud pause switch the collectors honour (app_state.monitoring_enabled; missing means on). */
export async function monitoring(): Promise<{ enabled: boolean }> {
  const { data, error } = await db().from("app_state").select("value").eq("key", "monitoring_enabled").maybeSingle();
  if (error) throw new Error(`monitoring: ${error.message}`);
  return { enabled: (data as { value: unknown } | null)?.value !== false };
}

export async function setMonitoring(enabled: boolean): Promise<{ enabled: boolean }> {
  // set_monitoring (000026) lets co-owners flip the owner's switch; older backends only have the direct write.
  const { error } = await db().rpc("set_monitoring", { p_enabled: enabled });
  if (error && /could not find the function|does not exist/i.test(error.message)) {
    const { error: e2 } = await db().from("app_state").upsert({ key: "monitoring_enabled", value: enabled, updated_at: new Date().toISOString() }, { onConflict: "owner_id,key" });
    if (e2) throw new Error(`monitoring: ${e2.message}`);
  } else if (error) throw new Error(`monitoring: ${error.message}`);
  return monitoring();
}

/** Cloud collection schedules (migration 000018). Only intervals from a fixed safe list are accepted by the database. */
export async function schedules(): Promise<JobSchedule[]> {
  const { data, error } = await db().rpc("get_collection_schedules");
  if (error) throw new Error(friendlyRpcError("schedules", error.message));
  return ((data ?? []) as Row[]).map((r) => ({
    job: r["job"] as ScheduledJob, everyMinutes: Number(r["every_minutes"]), options: (r["options"] as number[] | null) ?? [], cron: (r["cron"] as string | null) ?? null,
  }));
}

export async function setSchedule(job: ScheduledJob, everyMinutes: number): Promise<JobSchedule[]> {
  const { error } = await db().rpc("set_collection_schedule", { p_job: job, p_every_minutes: everyMinutes });
  if (error) throw new Error(friendlyRpcError("schedule", error.message));
  return schedules();
}

/** Monthly caps and this month's spend. The $20 total ceiling is enforced by the database. */
export async function budgetCaps(): Promise<BudgetCap[]> {
  const { data, error } = await db().rpc("budget_status");
  if (error) throw new Error(`budget: ${error.message}`);
  return ((data ?? []) as Row[]).map((r) => ({ scope: String(r["scope"]), capUsd: Number(r["monthly_cap_usd"]), spentUsd: Number(r["spent_usd"] ?? 0) }));
}

export async function setBudgetCap(scope: string, capUsd: number): Promise<BudgetCap[]> {
  const { error } = await db().rpc("set_budget_cap", { p_scope: scope, p_cap: Math.round(capUsd * 100) / 100 });
  if (error) throw new Error(friendlyRpcError("budget", error.message));
  return budgetCaps();
}

/** A missing function means the backend update hasn't been deployed yet; say so plainly. */
export function friendlyRpcError(what: string, message: string): string {
  if (/could not find the function|does not exist/i.test(message)) return `${what}: needs the latest backend update (run the deploy step)`;
  return `${what}: ${message}`;
}

const numOr0 = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const numOrNull = (v: unknown) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);

function usageDays(v: unknown): UsageDay[] {
  if (!Array.isArray(v)) return [];
  return v.map((d: Row) => ({ date: String(d["date"]), openMinutes: numOr0(d["openMinutes"]), activeMinutes: numOr0(d["activeMinutes"]), launches: numOr0(d["launches"]) }));
}

/** Owner only: every view-only login with its usage summary (migration 000025). */
export async function viewers(): Promise<ViewerSummary[]> {
  const { data, error } = await db().rpc("get_viewers");
  if (error) throw new Error(friendlyRpcError("viewers", error.message));
  return ((data ?? []) as Row[]).map((r) => ({
    userId: String(r["user_id"]),
    email: String(r["email"]),
    name: strOrNull(r["name"]),
    role: r["role"] === "co_owner" ? "co_owner" : "member",
    addedAt: String(r["added_at"]),
    lastSignInAt: strOrNull(r["last_sign_in_at"]),
    lastUsedAt: strOrNull(r["last_used_at"]),
    activeMinutes: numOr0(r["active_minutes"]),
    activeMinutes7d: numOr0(r["active_minutes_7d"]),
    daysUsed: numOr0(r["days_used"]),
    launches: numOr0(r["launches"]),
    saved: numOr0(r["saved"]),
  }));
}

/** Owner only: one viewer's daily minutes, time per page and saved items. */
export async function viewerDetails(userId: string): Promise<ViewerDetails | null> {
  const { data, error } = await db().rpc("viewer_details", { p_user_id: userId });
  if (error) throw new Error(friendlyRpcError("viewer details", error.message));
  if (!data || typeof data !== "object") return null;
  const d = data as Row;
  return {
    days: usageDays(d["days"]),
    pages: Array.isArray(d["pages"]) ? (d["pages"] as Row[]).map((p) => ({ page: String(p["page"]), seconds: numOr0(p["seconds"]) })) : [],
    saved: Array.isArray(d["saved"]) ? (d["saved"] as Row[]).map((x) => ({
      entityType: String(x["entityType"]), createdAt: String(x["createdAt"]), label: strOrNull(x["label"]), platform: strOrNull(x["platform"]), url: strOrNull(x["url"]),
    })) : [],
    alertsTotal: numOr0(d["alertsTotal"]),
    alertsUnread: numOr0(d["alertsUnread"]),
    firstUsed: strOrNull(d["firstUsed"]),
  };
}

/**
 * People management through the manage-viewer Edge Function (needs the service role). The function decides who may
 * do what: the owner everything, co-owners only members and requests.
 */
export async function manageViewer(body:
  | { action: "create"; email: string; password: string; name?: string | undefined; role?: PersonRole | undefined; beta?: boolean | undefined; vip?: boolean | undefined }
  | { action: "remove" | "deny"; userId: string }
  | { action: "set-password"; userId: string; password: string }
  | { action: "set-role"; userId: string; role: PersonRole }
  | { action: "approve"; userId: string; role?: PersonRole | undefined }): Promise<void> {
  const res = await invokeFunction("manage-viewer", body, 30_000);
  if (res.status === 404) throw new Error("Needs the latest backend update (run the deploy step).");
  const out = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(out.error ?? `HTTP ${res.status}`);
}

/** Owner and co-owners: people waiting for approval (migration 000026). */
export async function accessRequests(): Promise<AccessRequest[]> {
  const { data, error } = await db().rpc("get_access_requests");
  if (error) {
    if (/could not find the function|does not exist/i.test(error.message)) return [];
    throw new Error(`requests: ${error.message}`);
  }
  return ((data ?? []) as Row[]).map((r) => ({
    userId: String(r["user_id"]), email: String(r["email"]), name: strOrNull(r["name"]), note: strOrNull(r["note"]), createdAt: String(r["created_at"]),
  }));
}

/**
 * "Request access" from the sign-in screen: no session, only the app's public key. The password goes straight to the
 * request-access Edge Function (and from there to Supabase Auth); it is never logged or stored by the app.
 */
export async function requestAccess(req: { email: string; password: string; name: string; note?: string | undefined }): Promise<{ requested: boolean }> {
  if (!URL_ || !KEY) throw new Error("This copy of the app isn't set up. Download it again from the official download page.");
  let res: Response;
  try {
    res = await fetch(`${URL_}/functions/v1/request-access`, {
      method: "POST",
      headers: { apikey: KEY, "content-type": "application/json" },
      body: JSON.stringify({ email: req.email, password: req.password, name: req.name, note: req.note ?? null }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    throw new Error("Couldn't reach the server. Check your internet connection and try again.", { cause: err });
  }
  const out = (await res.json().catch(() => ({}))) as { error?: string; requested?: boolean };
  if (res.status === 404) throw new Error("Requests aren't open yet. Ask the owner for a login instead.");
  if (!res.ok) throw new Error(out.error ?? `Couldn't send the request (HTTP ${res.status}).`);
  return { requested: true };
}

/** Links (or with null, unlinks) the signed-in person's YouTube channel, then looks it up straight away. */
export async function linkYoutube(handle: string | null): Promise<{ handle: string | null }> {
  const { data, error } = await db().rpc("set_youtube_link", { p_handle: handle });
  if (error) {
    if (/could not find the function|does not exist/i.test(error.message)) throw new Error("Needs the latest backend update (run the deploy step).");
    if (/doesn't look like/i.test(error.message)) throw new Error("That doesn't look like a YouTube handle. Copy it from your channel page, like @yourname.");
    throw new Error(`Couldn't link the channel: ${error.message}`);
  }
  if (handle) await refreshOwn().catch(() => undefined);
  return { handle: typeof data === "string" ? data : null };
}

/** Re-checks the signed-in person's own Performance accounts now (at most every 5 minutes; the server enforces it). */
export async function refreshOwn(): Promise<{ status: string }> {
  const res = await invokeFunction("collect-own", {}, 120_000);
  if (res.status === 404) throw new Error("Needs the latest backend update (run the deploy step).");
  const out = (await res.json().catch(() => ({}))) as { status?: string; reason?: string };
  if (!res.ok) throw new Error(`Refresh failed (HTTP ${res.status})`);
  return { status: out.reason ?? String(out.status ?? "done") };
}

/** Removes one of the signed-in person's own Performance accounts (and its numbers). */
export async function disconnectOwn(accountId: string): Promise<{ removed: boolean }> {
  const { error, count } = await db().from("connected_accounts").delete({ count: "exact" }).eq("id", accountId);
  if (error) throw new Error(`Couldn't remove the account: ${error.message}`);
  return { removed: (count ?? 0) > 0 };
}

/**
 * Sends this login's local usage counters to the cloud (report_usage merges with greatest(), so repeats are harmless).
 * Returns false when signed out, offline or before the backend update: usage keeps counting locally either way.
 */
export async function reportUsage(days: UsageDay[], pages: Record<string, number>): Promise<boolean> {
  if (!URL_ || !KEY) return false;
  const { data } = await db().auth.getSession();
  if (!data.session) return false;
  const { error } = await db().rpc("report_usage", { p_days: days, p_pages: pages });
  return !error;
}

/** The signed-in person's profile, inventory, banner drop and themes (my_profile); null before the backend update. */
export async function myProfile(): Promise<MyProfile | null> {
  const { data, error } = await db().rpc("my_profile");
  if (error || !data || typeof data !== "object") return null;
  return parseProfile(data as Row);
}

/** Pure, for tests: shapes my_profile's JSON, dropping anything malformed. */
export function parseProfile(d: Row): MyProfile {
  const drop = (d["drop"] && typeof d["drop"] === "object" ? d["drop"] : {}) as Row;
  const inv = Array.isArray(d["inventory"]) ? (d["inventory"] as Row[]) : [];
  return {
    username: strOrNull(d["username"]),
    handle: strOrNull(d["handle"]),
    nextHandleChangeAt: strOrNull(d["nextHandleChangeAt"]),
    usernameChangedAt: strOrNull(d["usernameChangedAt"]),
    nextUsernameChangeAt: strOrNull(d["nextUsernameChangeAt"]),
    avatar: strOrNull(d["avatar"]),
    tags: Array.isArray(d["tags"]) ? (d["tags"] as unknown[]).filter((x): x is string => typeof x === "string").slice(0, 3) : [],
    bannerId: strOrNull(d["bannerId"]),
    customBanner: strOrNull(d["customBanner"]),
    customBannerOn: d["customBannerOn"] === true,
    borderId: strOrNull(d["borderId"]),
    frameId: strOrNull(d["frameId"]),
    borderDrop: (() => {
      const bd = (d["borderDrop"] && typeof d["borderDrop"] === "object" ? d["borderDrop"] : {}) as Row;
      return {
        borderIds: Array.isArray(bd["borderIds"]) ? (bd["borderIds"] as unknown[]).filter((x): x is string => typeof x === "string") : [],
        startedAt: String(bd["startedAt"] ?? ""),
        nextAt: String(bd["nextAt"] ?? ""),
      };
    })(),
    themeId: strOrNull(d["themeId"]),
    isVip: d["isVip"] === true,
    isBeta: d["isBeta"] === true,
    perksByRole: d["perksByRole"] === true,
    inventory: inv.filter((i) => typeof i?.["itemId"] === "string" && ["banner", "theme", "tag", "border", "frame"].includes(String(i["kind"])))
      .map((i) => ({ itemId: String(i["itemId"]), kind: i["kind"] as MyProfile["inventory"][number]["kind"], source: String(i["source"] ?? ""), grantedAt: String(i["grantedAt"] ?? "") })),
    drop: {
      bannerIds: Array.isArray(drop["bannerIds"]) ? (drop["bannerIds"] as unknown[]).filter((x): x is string => typeof x === "string") : [],
      startedAt: String(drop["startedAt"] ?? ""),
      nextAt: String(drop["nextAt"] ?? ""),
    },
    themeUnlocksLeft: d["themeUnlocksLeft"] === null || d["themeUnlocksLeft"] === undefined ? null : numOr0(d["themeUnlocksLeft"]),
  };
}

const PROFILE_RPC: Record<IpcRequest<"profile:act">["action"], string> = {
  username: "set_my_username", handle: "set_my_handle", avatar: "set_my_avatar", banner: "equip_banner", "unlock-theme": "unlock_theme", theme: "set_my_theme", claim: "claim_rewards", tags: "set_my_tags", "custom-banner": "set_my_custom_banner", border: "equip_border", frame: "equip_frame",
};
/** One profile change through its database function; returns why it was refused (null = done) and the fresh profile. */
export async function profileAct(req: IpcRequest<"profile:act">): Promise<ProfileActResult> {
  const args =
    req.action === "username" ? { p_name: req.name }
    : req.action === "handle" ? { p_handle: req.name.replace(/^@/, "") }
    : req.action === "avatar" ? { p_avatar: req.data }
    : req.action === "banner" ? { p_banner: req.id }
    : req.action === "unlock-theme" || req.action === "theme" ? { p_theme: req.id }
    : req.action === "tags" ? { p_tags: req.ids }
    : req.action === "border" ? { p_border: req.id }
    : req.action === "frame" ? { p_frame: req.id }
    : req.action === "custom-banner" ? { p_mode: req.mode, p_data: req.data ?? null }
    : { p_items: req.ids };
  const { data, error } = await db().rpc(PROFILE_RPC[req.action], args);
  if (error) {
    const missing = /could not find the function|does not exist/i.test(error.message);
    return { error: missing ? "Profiles need the latest backend update first." : "Couldn't save that. Check your connection and try again.", profile: await myProfile() };
  }
  return { error: req.action === "claim" ? null : (typeof data === "string" ? data : null), profile: await myProfile() };
}

/** The signed-in login's lifetime numbers from the cloud, or null if they aren't available (yet). */
export async function myLifetime(): Promise<CloudLifetime | null> {
  const { data, error } = await db().rpc("my_lifetime");
  if (error || !data || typeof data !== "object") return null;
  const d = data as Row;
  const pages = d["pages"] && typeof d["pages"] === "object" ? Object.fromEntries(Object.entries(d["pages"] as Row).map(([k, v]) => [k, numOr0(v)])) : {};
  return {
    days: usageDays(d["days"]),
    pages,
    saved: numOrNull(d["saved"]),
    alerts: numOrNull(d["alerts"]),
    feedback: numOrNull(d["feedback"]),
    memberSince: strOrNull(d["memberSince"]),
    itemsCollected: numOrNull(d["itemsCollected"]),
    creatorsSeen: numOrNull(d["creatorsSeen"]),
    trackedAccounts: numOrNull(d["trackedAccounts"]),
    linkedAccounts: numOrNull(d["linkedAccounts"]),
    watchlist: numOrNull(d["watchlist"]),
    savedFilters: numOrNull(d["savedFilters"]),
  };
}

/** Calls an owner-only Edge Function with the signed-in session. */
export async function invokeFunction(name: string, body: unknown, timeoutMs = 90_000): Promise<Response> {
  const { data } = await db().auth.getSession();
  if (!data.session || !URL_ || !KEY) throw new Error("Not signed in");
  return fetch(`${URL_}/functions/v1/${name}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, apikey: KEY, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

/**
 * Adds an account to track and looks it up straight away (collect-tracked with this id), so the person sees right
 * away whether the handle was found. Errors are written for people: they are shown as-is in the app.
 */
export async function addTracked(platform: TrackablePlatform, input: string): Promise<TrackedAddResult> {
  const ref = parseAccountInput(platform, input);
  if (!ref) throw new Error("That doesn't look like a channel name or link for this platform.");
  const { data, error } = await db().from("tracked_accounts").insert({ platform_id: platform, input: accountKey(ref) }).select("id").single();
  if (error) {
    if (/duplicate key|unique/i.test(error.message)) throw new Error("You're already tracking that account.");
    const cap = /up to (\d+) accounts/i.exec(error.message);
    if (cap) throw new Error(`You can track up to ${cap[1]} accounts. Remove one first.`);
    if (/shared limit/i.test(error.message)) throw new Error("The app has reached its shared limit of tracked YouTube channels. Try a channel someone already tracks, or try again later.");
    if (/does not exist|could not find/i.test(error.message)) throw new Error("Needs the latest backend update (run the deploy step).");
    throw new Error(`Couldn't add the account: ${error.message}`);
  }
  const id = String((data as Row)["id"]);
  try {
    const res = await invokeFunction("collect-tracked", { id });
    if (res.status === 404) throw new Error("Saved. It will be looked up once the latest backend update is deployed.");
  } catch (err) {
    // The account is saved either way; the 3-hourly run will look it up.
    if (err instanceof Error && err.message.startsWith("Saved.")) return { id, status: "pending", displayName: null, error: err.message };
    return { id, status: "pending", displayName: null, error: "Saved. The first lookup didn't finish; it will run again within 3 hours." };
  }
  const row = await db().from("tracked_accounts").select("status, display_name, error").eq("id", id).maybeSingle();
  const r = (row.data ?? {}) as Row;
  const status = r["status"] === "active" || r["status"] === "not_found" || r["status"] === "error" ? r["status"] : "pending";
  return { id, status, displayName: typeof r["display_name"] === "string" ? r["display_name"] : null, error: typeof r["error"] === "string" ? r["error"] : null };
}

export async function removeTracked(id: string): Promise<{ removed: boolean }> {
  const { error, count } = await db().from("tracked_accounts").delete({ count: "exact" }).eq("id", id);
  if (error) throw new Error(`Couldn't remove the account: ${error.message}`);
  return { removed: (count ?? 0) > 0 };
}

/** Re-checks one tracked account (or all of them) now instead of waiting for the 3-hourly run. */
export async function refreshTracked(id?: string): Promise<{ started: boolean }> {
  const res = await invokeFunction("collect-tracked", id ? { id } : {}, 120_000);
  if (res.status === 404) throw new Error("Needs the latest backend update (run the deploy step).");
  if (!res.ok) throw new Error(`Refresh failed (HTTP ${res.status})`);
  return { started: true };
}

export async function isSignedIn(): Promise<boolean> {
  if (!URL_ || !KEY) return false;
  const { data } = await db().auth.getSession();
  return Boolean(data.session);
}
/** Tracked accounts that are live right now (v_tracked_accounts.live_now). Empty before migration 000022. */
export async function trackedLiveNow(): Promise<{ id: string; name: string; platform: string; url: string | null }[]> {
  const { data, error } = await db().from("v_tracked_accounts").select("id, platform_id, display_name, handle, profile_url, live_now").eq("live_now", true);
  if (error) {
    if (/does not exist|could not find/i.test(error.message)) return [];
    throw new Error(`tracked live: ${error.message}`);
  }
  return ((data ?? []) as Row[]).map((r) => ({
    id: String(r["id"]),
    name: String(r["display_name"] ?? r["handle"] ?? "A tracked account"),
    platform: String(r["platform_id"]),
    url: typeof r["profile_url"] === "string" ? r["profile_url"] : null,
  }));
}

/**
 * Sends in-app feedback through the send-feedback Edge Function, which saves it and emails the owner with the
 * fixed subject tag "[SocialIntel Feedback]". Errors are written for people.
 */
export async function sendFeedback(kind: FeedbackKind, message: string, name: string | undefined, appVersion: string): Promise<FeedbackResult> {
  let res: Response;
  try {
    res = await invokeFunction("send-feedback", { kind, message, name: name ?? null, appVersion }, 30_000);
  } catch (err) {
    if (err instanceof Error && err.message === "Not signed in") throw new Error("Sign in again to send feedback.", { cause: err });
    throw new Error("Couldn't reach the server. Check your internet connection and try again.", { cause: err });
  }
  if (res.status === 404) throw new Error("Feedback needs the latest backend update (run the deploy step).");
  const out = (await res.json().catch(() => ({}))) as Partial<FeedbackResult> & { error?: string };
  if (!res.ok || typeof out.id !== "number") throw new Error(out.error ?? `Couldn't send feedback (HTTP ${res.status}).`);
  return { id: out.id, status: out.status === "emailed" ? "emailed" : "saved", subject: String(out.subject ?? "") };
}
