import {
  YoutubeAdapter, fetchChannelFeed, fetchFeaturedChannels, fetchYoutubeChannelStats, latestUpload, mapLimited, recentVideoIds, runCollection,
  type AdapterContext, type ChannelFeed,
} from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseCollectionStore, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";
import { CONTENT_FOCUS, feedPlan, type ScanGuard } from "./scan-plan";

/**
 * Wide YouTube scan without search.list (2026-12-15, "scan tremendously more"):
 *  1. Every channel seen in the US/CA charts joins a channel pool (table youtube_channel_pool).
 *  2. The pool grows through the channels those channels feature (channelSections.list, 1 unit each).
 *  3. Each channel's country is read once a month (channels.list, 1 unit per 50); channels outside the US / Canada are dropped.
 *  4. Every run reads the free upload feeds of the channels due for a look (busy channels every 2 h, quiet ones once a day).
 *  5. Videos published in the last 48 h get their stats from videos.list (1 unit per 50) and go through the same
 *     North America / English filter as the charts (backend/integrations/src/focus/language.ts).
 * Brakes: stops spending quota when the last 24 h used 8,500 of the 10,000 free daily units, and reads fewer feeds
 * (or none) as the database nears the free plan's 500 MB.
 */
const SPEC: JobSpec = { name: "collect-youtube-feeds", platform: "youtube", everyMinutes: 30, respectsPause: true };

serve(async (req) => {
  const log = logger("edge:collect-youtube-feeds");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });

  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const adapter = new YoutubeAdapter();
  const budget = supabaseBudgetGuard(db);
  const store = supabaseCollectionStore(db);

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    const guard = rpc<ScanGuard>(await db.rpc("svc_scan_guard"), "scan guard");
    const plan = feedPlan(guard);
    log.info("scan plan", { ...guard, ...plan });
    if (plan.feeds === 0) return { status: "succeeded", itemsIn: 0, itemsNew: 0 };

    await db.rpc("svc_pool_seed");

    // Countries for channels not checked yet (or checked more than 30 days ago).
    const unknown = rpc<string[]>(await db.rpc("svc_pool_unknown", { p_limit: plan.countryChecks }), "pool unknown") ?? [];
    if (unknown.length) {
      const usage = await budget.reserve("youtube", "channels.list:pool", 0, Math.ceil(unknown.length / 50), runId);
      try {
        const stats = await fetchYoutubeChannelStats(unknown, ctx);
        if (usage !== null) await budget.settle(usage, 0, true);
        const found = new Set(stats.map((s) => s.channelId));
        rpc(await db.rpc("svc_pool_set_countries", {
          p_rows: stats.map((s) => ({ id: s.channelId, country: s.country, subscribers: s.subscribers })),
          p_missing: unknown.filter((id) => !found.has(id)),
        }), "pool countries");
      } catch (err) {
        if (usage !== null) await budget.settle(usage, null, false).catch(() => undefined);
        log.warn("country check failed", { error: message(err) });
      }
    }

    // Grow the pool through featured channels.
    if (plan.expand > 0) {
      const seeds = rpc<string[]>(await db.rpc("svc_pool_expand_batch", { p_limit: plan.expand }), "pool expand") ?? [];
      const found = new Set<string>();
      for (const id of seeds) {
        const usage = await budget.reserve("youtube", "channelSections.list", 0, 1, runId);
        try {
          for (const c of await fetchFeaturedChannels(id, ctx)) found.add(c);
          if (usage !== null) await budget.settle(usage, 0, true);
        } catch (err) {
          if (usage !== null) await budget.settle(usage, null, false).catch(() => undefined);
          log.warn("featured channels failed", { error: message(err) });
        }
      }
      if (found.size) await db.rpc("svc_pool_add", { p_ids: [...found], p_source: "featured" });
    }

    // Free upload feeds of the channels due for a look.
    const due = rpc<{ channel_id: string; country: string | null }[]>(await db.rpc("svc_pool_feed_batch", { p_limit: plan.feeds }), "feed batch") ?? [];
    if (!due.length) return { status: "succeeded", itemsIn: 0, itemsNew: 0 };
    const feeds: (ChannelFeed | null | "gone")[] = await mapLimited(due, 12, async (c) => (await fetchChannelFeed(c.channel_id, ctx)) ?? "gone");
    const readable = feeds.filter((f): f is ChannelFeed => Boolean(f) && f !== "gone");
    rpc(await db.rpc("svc_pool_feed_results", {
      p_rows: due.map((c, i) => {
        const f = feeds[i];
        return { id: c.channel_id, gone: f === "gone", latest: f && f !== "gone" ? latestUpload(f) : null, ok: Boolean(f) };
      }),
    }), "feed results");
    const failedFeeds = feeds.filter((f) => f === null).length;

    // Stats for recent uploads, 50 per call, through the North America / English filter.
    const recent = recentVideoIds(readable, ctx.now(), 48).slice(0, plan.maxVideos);
    const known = due.map((c) => `${c.channel_id}=${c.country ?? ""}`);
    let itemsIn = 0, itemsNew = 0, failures = 0, calls = 0;
    for (let i = 0; i < recent.length; i += 50) {
      const ids = recent.slice(i, i + 50).map((r) => r.id);
      calls++;
      const r = await runCollection(adapter, { platform: "youtube", kind: "videos", params: { ids, focus: CONTENT_FOCUS, knownCountries: known } }, ctx, budget, store, runId);
      if (r.status === "succeeded") { itemsIn += r.itemsIn; itemsNew += r.itemsNew; }
      else if (r.status === "failed") {
        failures++;
        if (r.error.kind === "auth" || r.error.kind === "rate_limited") return { status: "failed", itemsIn, itemsNew, error: r.error.message };
      } else break; // budget cap
    }
    const note = `${due.length} feeds read${failedFeeds ? ` (${failedFeeds} failed)` : ""}, ${recent.length} recent videos`;
    log.info("feeds done", { note, itemsIn, itemsNew });
    if (failures === 0) return { status: "succeeded", itemsIn, itemsNew };
    return { status: failures === calls ? "failed" : "partial", itemsIn, itemsNew, error: `${failures} of ${calls} videos.list calls failed; ${note}` };
  });
  return json(200, { status });
});

function rpc<T = unknown>(res: { data: unknown; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));
