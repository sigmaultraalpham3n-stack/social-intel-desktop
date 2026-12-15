import type { SupabaseClient } from "@supabase/supabase-js";
import {
  AdapterError, fetchChannelAnalytics, fetchRetentionCurve, fetchVideoAnalytics, refreshGoogleTokens,
  type AdapterContext, type GoogleTokens,
} from "@sid/integrations";
import { check } from "./own-store";

/** Retention curves are fetched for the newest videos only, and at most once a day each. */
const CURVES_PER_RUN = 10;
const CURVE_MAX_AGE_MS = 24 * 3600_000;

interface Account { id: string; owner_id: string; vault_secret_name: string }

/**
 * One signed-in YouTube channel: refreshes the Google access token, then stores 28-day channel totals (on the
 * latest account observation), lifetime analytics for every stored video, and retention curves for the newest ones.
 * Runs after the public-stats pass, so the videos are already in content_items. Returns the number of videos updated.
 * Only a failed token refresh is an "auth" error (the person must sign in again); a refused report is not.
 */
export async function syncYoutubeAnalytics(
  db: SupabaseClient, ctx: AdapterContext, client: { clientId: string; clientSecret: string }, a: Account, now: string,
): Promise<number> {
  const raw = check(await db.rpc("svc_vault_get", { p_name: a.vault_secret_name }), "read tokens") as string | null;
  if (!raw) throw new AdapterError("Google tokens missing", "auth", false);
  let tokens = JSON.parse(raw) as GoogleTokens;
  if (Date.parse(tokens.accessExpiresAt) - Date.now() < 5 * 60_000) {
    tokens = await refreshGoogleTokens(client.clientId, client.clientSecret, tokens, ctx);
    check(await db.rpc("svc_vault_put", { p_name: a.vault_secret_name, p_value: JSON.stringify(tokens) }), "save tokens");
  }
  const reportErr = (err: unknown) => (err instanceof AdapterError && err.kind === "auth"
    ? new AdapterError(`YouTube Analytics refused the report: ${err.message}`, "upstream", false) : err);

  // Channel totals, last 28 days.
  try {
    const ch = await fetchChannelAnalytics(tokens.accessToken, ctx, 28);
    const { data: latest } = await db.from("own_account_observations").select("id, extra").eq("account_id", a.id)
      .order("observed_at", { ascending: false }).limit(1).maybeSingle();
    if (latest) {
      const extra = { ...((latest.extra as Record<string, unknown>) ?? {}), analytics_28d: ch, analytics_at: now };
      check(await db.from("own_account_observations").update({ extra }).eq("id", latest.id), "save channel analytics");
    }
  } catch (err) { throw reportErr(err); }

  // This person's stored videos on this channel (seen in the last 30 days).
  const since = new Date(Date.now() - 30 * 86400_000).toISOString();
  const obs = check(await db.from("own_content_observations").select("item_id, content_items(external_id, published_at)")
    .eq("account_id", a.id).gte("observed_at", since).order("observed_at", { ascending: false }).limit(2000), "read videos") as
    unknown as { item_id: string; content_items: { external_id: string; published_at: string | null } | null }[];
  const videos = new Map<string, { itemId: string; publishedAt: string | null }>();
  for (const o of obs) if (o.content_items && !videos.has(o.content_items.external_id)) videos.set(o.content_items.external_id, { itemId: o.item_id, publishedAt: o.content_items.published_at });
  if (!videos.size) return 0;

  let rows;
  try { rows = await fetchVideoAnalytics(tokens.accessToken, [...videos.keys()], ctx); } catch (err) { throw reportErr(err); }
  const upserts = rows.filter((r) => videos.has(r.videoId)).map((r) => ({
    owner_id: a.owner_id, account_id: a.id, item_id: videos.get(r.videoId)!.itemId, observed_at: now,
    views: r.views, watch_minutes: r.watchMinutes, avg_view_duration_s: r.avgViewDurationS, avg_view_pct: r.avgViewPct,
    likes: r.likes, dislikes: r.dislikes, comments: r.comments, shares: r.shares,
    subscribers_gained: r.subscribersGained, subscribers_lost: r.subscribersLost,
  }));
  if (upserts.length) check(await db.from("own_video_analytics").upsert(upserts, { onConflict: "owner_id,item_id" }), "save video analytics");

  // Retention curves: newest videos whose curve is missing or older than a day.
  const { data: have } = await db.from("own_video_analytics").select("item_id, retention_at").eq("owner_id", a.owner_id).eq("account_id", a.id);
  const fresh = new Set((have ?? []).filter((h) => h.retention_at && Date.now() - Date.parse(String(h.retention_at)) < CURVE_MAX_AGE_MS).map((h) => String(h.item_id)));
  const withRow = new Set(upserts.map((u) => u.item_id));
  const due = [...videos.entries()]
    .filter(([, v]) => withRow.has(v.itemId) && !fresh.has(v.itemId))
    .sort((x, y) => Date.parse(y[1].publishedAt ?? "0") - Date.parse(x[1].publishedAt ?? "0"))
    .slice(0, CURVES_PER_RUN);
  for (const [videoId, v] of due) {
    try {
      const curve = await fetchRetentionCurve(tokens.accessToken, videoId, ctx);
      check(await db.from("own_video_analytics").update({ retention: curve.length ? curve : null, retention_at: now })
        .eq("owner_id", a.owner_id).eq("item_id", v.itemId), "save retention");
    } catch (err) {
      ctx.log.warn("retention curve failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }
  return upserts.length;
}
