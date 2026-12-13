import {
  fetchOwnYoutube, fetchTikTokProfile, fetchTikTokVideos, refreshTikTokTokens, AdapterError,
  type AdapterContext, type TikTokTokens,
} from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";
import { check, storeOwnContent, upsertAccount } from "./own-store";

const SPEC: JobSpec = { name: "collect-own", platform: null, everyMinutes: 360, respectsPause: true };

serve(async (req) => {
  const log = logger("edge:collect-own");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async () => {
    const now = new Date().toISOString();
    let itemsIn = 0;
    const errors: string[] = [];

    // YouTube: public channel stats for the configured handle.
    const { data: h } = await db.from("app_state").select("value").eq("key", "own_youtube_handle").maybeSingle();
    if (typeof h?.value === "string" && h.value) {
      try {
        const ch = await fetchOwnYoutube(h.value, ctx);
        const accountId = await upsertAccount(db, { platform_id: "youtube", external_id: ch.channelId, handle: ch.handle, scopes: ["public"] });
        check(await db.from("own_account_observations").insert({
          account_id: accountId, observed_at: now, followers: ch.subscribers, views: ch.views,
          extra: { video_count: ch.videoCount, title: ch.title, thumbnail_url: ch.thumbnailUrl },
        }), "insert youtube account observation");
        await storeOwnContent(db, accountId, "youtube", "youtube_30d", ch.videos.map((v) => ({
          external_id: v.id, content_type: v.contentType, url: v.url, title: v.title, thumbnail_url: v.thumbnailUrl,
          published_at: v.publishedAt, duration_s: v.durationS, views: v.views, likes: v.likes, comments: v.comments, shares: null,
        })), now);
        itemsIn += ch.videos.length;
      } catch (err) {
        errors.push(`youtube: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    // TikTok: every connected account (tokens in Vault).
    const clientKey = env("TIKTOK_CLIENT_KEY");
    const clientSecret = env("TIKTOK_CLIENT_SECRET");
    const { data: accounts } = await db.from("connected_accounts").select("id, external_id, vault_secret_name, status").eq("platform_id", "tiktok");
    for (const a of (accounts ?? []) as { id: string; external_id: string; vault_secret_name: string | null; status: string }[]) {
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
          account_id: a.id, observed_at: now, followers: profile.followers, likes: profile.likes, views: null,
          extra: { following: profile.following, video_count: profile.videoCount, display_name: profile.displayName, avatar_url: profile.avatarUrl },
        }), "insert tiktok account observation");
        await storeOwnContent(db, a.id, "tiktok", "own", videos.filter((v) => v.url).map((v) => ({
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
    if (!errors.length) return { status: "succeeded", itemsIn, itemsNew: 0 };
    return { status: itemsIn > 0 ? "partial" : "failed", itemsIn, itemsNew: 0, error: errors.join("; ") };
  });
  return json(200, { status });
});
