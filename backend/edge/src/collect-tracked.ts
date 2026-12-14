import {
  AdapterError, KickApi, TwitchAdapter, fetchTrackedKick, fetchTrackedTwitch, fetchTrackedYoutube, type AdapterContext, type TrackedSnapshot,
} from "@sid/integrations";
import { parseAccountInput, TRACKABLE_PLATFORMS, type TrackablePlatform } from "@sid/shared";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseCollectionStore, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";
import { check } from "./own-store";
import { itemIds, saveHighlights } from "./highlight-store";

/**
 * Accounts the owner chose to track (any public YouTube or Twitch channel). Every 3 h, or right away for one account
 * when the desktop app adds it (POST {"id": "<tracked account id>"} with the owner's token).
 */
const SPEC: JobSpec = { name: "collect-tracked", platform: null, everyMinutes: 180, respectsPause: true };

interface TrackedRow { id: string; platform_id: string; input: string }

serve(async (req) => {
  const log = logger("edge:collect-tracked");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });
  let onlyId: string | null = null;
  if (req.method === "POST") {
    const body = (await req.json().catch(() => ({}))) as { id?: unknown };
    if (typeof body.id === "string" && /^[0-9a-f-]{36}$/i.test(body.id)) onlyId = body.id;
  }

  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const twitch = new TwitchAdapter();
  const kick = new KickApi();
  const budget = supabaseBudgetGuard(db);
  const store = supabaseCollectionStore(db);

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    let q = db.from("tracked_accounts").select("id, platform_id, input").order("added_at");
    if (onlyId) q = q.eq("id", onlyId);
    const rows = check(await q, "read tracked accounts") as TrackedRow[];
    let itemsIn = 0, itemsNew = 0;
    const errors: string[] = [];
    // A missing or wrong key fails every account of that platform: skip the rest of them, keep the others going.
    const authFailed = new Map<string, string>();

    for (const row of rows) {
      const now = new Date().toISOString();
      const ref = (TRACKABLE_PLATFORMS as readonly string[]).includes(row.platform_id)
        ? parseAccountInput(row.platform_id as TrackablePlatform, row.input) : null;
      if (!ref) {
        await db.from("tracked_accounts").update({ status: "not_found", error: "Not a valid handle or link", last_checked_at: now }).eq("id", row.id);
        continue;
      }
      const blocked = authFailed.get(ref.platform);
      if (blocked) {
        await db.from("tracked_accounts").update({ status: "error", error: blocked.slice(0, 300), last_checked_at: now }).eq("id", row.id);
        continue;
      }
      // Free APIs, but log the calls so quota use shows up next to everything else.
      const usage = ref.platform === "youtube" ? { provider: "youtube", units: 3 } : ref.platform === "twitch" ? { provider: "twitch", units: 4 } : { provider: "kick", units: 1 };
      const reservation = await budget.reserve(usage.provider, "tracked:channel", 0, usage.units, runId);
      try {
        const snap: TrackedSnapshot = ref.platform === "youtube" ? await fetchTrackedYoutube(ref, ctx)
          : ref.platform === "twitch" ? await fetchTrackedTwitch(ref, twitch, ctx) : await fetchTrackedKick(ref, kick, ctx);
        if (reservation !== null) await budget.settle(reservation, 0, true);
        const p = snap.profile;
        const creator = check(await db.from("creators").upsert({
          platform_id: ref.platform, external_id: p.externalId, handle: p.handle, display_name: p.displayName,
          profile_url: p.profileUrl, avatar_url: p.avatarUrl, last_seen_at: now,
        }, { onConflict: "owner_id,platform_id,external_id" }).select("id").single(), "upsert creator") as { id: string };
        if (p.followers !== null || p.totalViews !== null || p.videoCount !== null) {
          check(await db.from("creator_observations").insert({
            creator_id: creator.id, observed_at: now, followers: p.followers, total_views: p.totalViews, video_count: p.videoCount,
            source_provider: ref.platform, source_endpoint: "tracked:channel",
          }), "insert creator observation");
        }
        if (snap.batch.items.length) {
          const saved = await store.saveBatch(snap.batch, runId);
          itemsIn += saved.itemsIn;
          itemsNew += saved.itemsNew;
        }
        if (snap.highlights.size) {
          const ids = await itemIds(db, ref.platform, [...snap.highlights.keys()]);
          for (const [ext, list] of snap.highlights) {
            const id = ids.get(ext);
            if (id) await saveHighlights(db, id, "twitch_clips", list, "found");
          }
        }
        check(await db.from("tracked_accounts").update({
          status: "active", error: null, last_checked_at: now, creator_id: creator.id, external_id: p.externalId, is_live: snap.live,
          handle: p.handle, display_name: p.displayName, profile_url: p.profileUrl, avatar_url: p.avatarUrl,
        }).eq("id", row.id), "update tracked account");
      } catch (err) {
        if (reservation !== null) await budget.settle(reservation, null, false).catch(() => undefined);
        const notFound = err instanceof AdapterError && err.kind === "not_available";
        const message = err instanceof Error ? err.message : String(err);
        await db.from("tracked_accounts").update({
          status: notFound ? "not_found" : "error", error: message.slice(0, 300), last_checked_at: now,
        }).eq("id", row.id);
        if (!notFound) errors.push(`${row.platform_id} ${row.input}: ${message}`);
        if (err instanceof AdapterError && err.kind === "auth") authFailed.set(ref.platform, message);
      }
    }
    if (!errors.length) return { status: "succeeded", itemsIn, itemsNew };
    return { status: errors.length >= rows.length ? "failed" : "partial", itemsIn, itemsNew, error: errors.join("; ").slice(0, 1000) };
  });
  return json(200, { status });
});
