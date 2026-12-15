import {
  fetchTikTokProfile, fetchTikTokVideos, fetchYoutubeChannel, refreshTikTokTokens, AdapterError,
  type AdapterContext, type TikTokTokens,
} from "@sid/integrations";
import { syncYoutubeAnalytics } from "./youtube-analytics-sync";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseJobStore } from "@sid/store-supabase";
import { authorize, caller, env, json, logger, serve, serviceClient } from "./runtime";
import { check, storeOwnContent, upsertAccount } from "./own-store";

/**
 * Performance tab numbers, for every person who linked an account. Each person's rows carry their own owner_id, so
 * nobody sees anyone else's Performance data (RLS, migration 000026).
 *
 * Callers: the scheduler (everyone, every 6 h by default) or a signed-in person from the app (POST {}: only their own
 * accounts, at most once every 5 minutes). Waiting (unapproved) logins can't call it.
 */
const SPEC: JobSpec = { name: "collect-own", platform: null, everyMinutes: 360, respectsPause: true };
const MANUAL_GAP_MS = 5 * 60_000;

interface LinkRow { owner_id: string; youtube_handle: string | null }
interface TikTokRow { id: string; owner_id: string; external_id: string; vault_secret_name: string | null; status: string; last_sync_at: string | null }

serve(async (req) => {
  const log = logger("edge:collect-own");
  const db = serviceClient();

  let onlyUser: string | null = null;
  let trigger: "schedule" | "manual";
  if (req.headers.get("x-cron-secret") && (await authorize(req, db)) === "schedule") {
    trigger = "schedule";
  } else {
    const me = await caller(req, db);
    if (!me || me.role === "pending") return json(401, { error: "unauthorized" });
    trigger = "manual";
    onlyUser = me.userId;
    const { data: recent } = await db.from("connected_accounts").select("last_sync_at").eq("owner_id", me.userId)
      .gte("last_sync_at", new Date(Date.now() - MANUAL_GAP_MS).toISOString()).limit(1);
    if (recent?.length) return json(200, { status: "skipped", reason: "Refreshed less than 5 minutes ago." });
  }
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };

  // A manual refresh by one person runs outside the shared job bookkeeping (it would show as the app-wide job).
  const work = async () => {
    const now = new Date().toISOString();
    let itemsIn = 0;
    const errors: string[] = [];

    // YouTube: public channel stats for each person's linked handle (performance_links).
    let lq = db.from("performance_links").select("owner_id, youtube_handle").not("youtube_handle", "is", null);
    if (onlyUser) lq = lq.eq("owner_id", onlyUser);
    const links = (check(await lq, "read links") ?? []) as LinkRow[];
    for (const l of links) {
      const h = l.youtube_handle!;
      try {
        const ch = await fetchYoutubeChannel(h.startsWith("UC") ? { by: "id", value: h } : { by: "handle", value: h }, ctx);
        // A channel linked through Google sign-in keeps its scopes, tokens and status (expired stays expired).
        const { data: prev } = await db.from("connected_accounts").select("scopes, status, vault_secret_name")
          .eq("owner_id", l.owner_id).eq("platform_id", "youtube").eq("external_id", ch.channelId).maybeSingle();
        const signedIn = Boolean(prev?.vault_secret_name);
        const accountId = await upsertAccount(db, {
          owner_id: l.owner_id, platform_id: "youtube", external_id: ch.channelId, handle: ch.handle,
          scopes: signedIn ? (prev!.scopes as string[]) : ["public"], ...(signedIn ? { status: String(prev!.status) } : {}),
        });
        check(await db.from("own_account_observations").insert({
          owner_id: l.owner_id, account_id: accountId, observed_at: now, followers: ch.subscribers, views: ch.views,
          extra: { video_count: ch.videoCount, title: ch.title, thumbnail_url: ch.thumbnailUrl },
        }), "insert youtube account observation");
        await storeOwnContent(db, l.owner_id, accountId, "youtube", "youtube_30d", ch.videos.map((v) => ({
          external_id: v.id, content_type: v.contentType, url: v.url, title: v.title, thumbnail_url: v.thumbnailUrl,
          published_at: v.publishedAt, duration_s: v.durationS, views: v.views, likes: v.likes, comments: v.comments, shares: null,
        })), now);
        await db.from("performance_links").update({ youtube_error: null }).eq("owner_id", l.owner_id);
        itemsIn += ch.videos.length;
      } catch (err) {
        const notFound = err instanceof AdapterError && err.kind === "not_available";
        const msg = notFound ? `We couldn't find the YouTube channel ${h}. Check the handle on your channel page.` : "YouTube didn't answer this time. It will try again at the next refresh.";
        await db.from("performance_links").update({ youtube_error: msg }).eq("owner_id", l.owner_id);
        if (!notFound) errors.push(`youtube: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // YouTube Analytics (Google sign-in): watch time, retention and per-video analytics for signed-in channels.
    const gid = env("GOOGLE_CLIENT_ID");
    const gsecret = env("GOOGLE_CLIENT_SECRET");
    let gq = db.from("connected_accounts").select("id, owner_id, vault_secret_name, status").eq("platform_id", "youtube").not("vault_secret_name", "is", null);
    if (onlyUser) gq = gq.eq("owner_id", onlyUser);
    const { data: gAccounts } = await gq;
    for (const a of (gAccounts ?? []) as { id: string; owner_id: string; vault_secret_name: string; status: string }[]) {
      if (a.status !== "active") continue;
      if (!gid || !gsecret) { errors.push("youtube analytics: Google client id/secret not set"); break; }
      try {
        itemsIn += await syncYoutubeAnalytics(db, ctx, { clientId: gid, clientSecret: gsecret }, a, now);
      } catch (err) {
        if (err instanceof AdapterError && err.kind === "auth") await db.from("connected_accounts").update({ status: "expired" }).eq("id", a.id);
        errors.push(`youtube analytics: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // TikTok: every connected account (tokens in Vault).
    const clientKey = env("TIKTOK_CLIENT_KEY");
    const clientSecret = env("TIKTOK_CLIENT_SECRET");
    let tq = db.from("connected_accounts").select("id, owner_id, external_id, vault_secret_name, status, last_sync_at").eq("platform_id", "tiktok");
    if (onlyUser) tq = tq.eq("owner_id", onlyUser);
    const { data: accounts } = await tq;
    for (const a of (accounts ?? []) as TikTokRow[]) {
      if (a.status !== "active" || !a.vault_secret_name) continue;
      try {
        if (!clientKey || !clientSecret) throw new AdapterError("TikTok client key/secret not set", "auth", false);
        const raw = check(await db.rpc("svc_vault_get", { p_name: a.vault_secret_name }), "read tokens") as string | null;
        if (!raw) throw new AdapterError("TikTok tokens missing", "auth", false);
        let tokens = JSON.parse(raw) as TikTokTokens;
        if (Date.parse(tokens.accessExpiresAt) - Date.now() < 10 * 60_000) {
          tokens = await refreshTikTokTokens(clientKey, clientSecret, tokens.refreshToken, ctx);
          check(await db.rpc("svc_vault_put", { p_name: a.vault_secret_name, p_value: JSON.stringify(tokens) }), "save tokens");
        }
        const profile = await fetchTikTokProfile(tokens.accessToken, ctx);
        const videos = await fetchTikTokVideos(tokens.accessToken, ctx);
        check(await db.from("own_account_observations").insert({
          owner_id: a.owner_id, account_id: a.id, observed_at: now, followers: profile.followers, likes: profile.likes, views: null,
          extra: { following: profile.following, video_count: profile.videoCount, display_name: profile.displayName, avatar_url: profile.avatarUrl },
        }), "insert tiktok account observation");
        await storeOwnContent(db, a.owner_id, a.id, "tiktok", "own", videos.filter((v) => v.url).map((v) => ({
          external_id: v.id, content_type: "video", url: v.url!, title: v.title, thumbnail_url: v.coverUrl, published_at: v.createdAt,
          duration_s: v.durationS, views: v.views, likes: v.likes, comments: v.comments, shares: v.shares,
        })), now);
        await db.from("connected_accounts").update({ last_sync_at: now, handle: profile.username }).eq("id", a.id);
        itemsIn += videos.length;
      } catch (err) {
        if (err instanceof AdapterError && err.kind === "auth") await db.from("connected_accounts").update({ status: "expired" }).eq("id", a.id);
        errors.push(`tiktok: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (!errors.length) return { status: "succeeded" as const, itemsIn, itemsNew: 0 };
    return { status: itemsIn > 0 ? "partial" as const : "failed" as const, itemsIn, itemsNew: 0, error: errors.join("; ").slice(0, 1000) };
  };

  if (onlyUser) {
    const r = await work();
    return json(200, { status: r.status });
  }
  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, work);
  return json(200, { status });
});
