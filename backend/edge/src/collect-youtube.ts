import { YoutubeAdapter, fetchYoutubeChannelStats, runCollection, type AdapterContext, type CollectJob } from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseCollectionStore, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";
import { CONTENT_FOCUS } from "./scan-plan";

/** YouTube video categories collected each run (in addition to the overall chart). Ids are YouTube's own. */
export const YOUTUBE_CATEGORIES: Record<string, string> = {
  "10": "Music", "17": "Sports", "20": "Gaming", "22": "People & Blogs", "23": "Comedy", "24": "Entertainment",
  "25": "News & Politics", "26": "Howto & Style", "27": "Education", "28": "Science & Technology", "1": "Film & Animation",
  "2": "Autos & Vehicles", "15": "Pets & Animals", "19": "Travel & Events",
};


/** Charts read each run: mostly North America (Jackson, 2026-12-15). */
export const YOUTUBE_REGIONS = ["US", "CA"] as const;

/**
 * Pages of 50 read per chart (2026-12-15, "scan more"): the overall chart to its end (200 videos), category charts 2 pages.
 * About 64 quota units a run plus channel-country lookups for channels not already in the feed pool.
 */
export const CHART_PAGES = { all: 4, category: 2 } as const;

const SPEC: JobSpec = { name: "collect-youtube", platform: "youtube", everyMinutes: 120, respectsPause: true };

serve(async (req) => {
  const log = logger("edge:collect-youtube");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });

  // The app focuses on North America (Jackson, 2026-12-14 and 12-15); the old app_state.youtube_regions setting is no longer read.
  const regions = YOUTUBE_REGIONS;

  const adapter = new YoutubeAdapter();
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const budget = supabaseBudgetGuard(db);
  const store = supabaseCollectionStore(db);

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    let itemsIn = 0, itemsNew = 0, failures = 0, attempts = 0;
    // Channel countries already known from the feed pool are not looked up again (saves 1 unit per 50 channels).
    const known = await db.rpc("svc_pool_countries");
    const knownCountries = known.error ? [] : ((known.data ?? []) as string[]);
    for (const regionCode of regions) {
      const jobs: CollectJob[] = [
        { platform: "youtube", kind: "charts", params: { regionCode, focus: CONTENT_FOCUS, pages: CHART_PAGES.all, knownCountries } },
        ...Object.keys(YOUTUBE_CATEGORIES).map((videoCategoryId) => ({
          platform: "youtube" as const, kind: "charts", params: { regionCode, videoCategoryId, focus: CONTENT_FOCUS, pages: CHART_PAGES.category, knownCountries },
        })),
      ];
      for (const job of jobs) {
        const r = await runCollection(adapter, job, ctx, budget, store, runId);
        // Some categories have no chart in some regions (YouTube answers 404): skip those quietly.
        if (r.status === "failed" && r.error.kind === "not_available" && job.params["videoCategoryId"]) continue;
        attempts++;
        if (r.status === "succeeded") { itemsIn += r.itemsIn; itemsNew += r.itemsNew; }
        else if (r.status === "failed") {
          failures++;
          // A bad key fails everything, so stop early.
          if (r.error.kind === "auth") return { status: "failed", itemsIn, itemsNew, error: r.error.message };
        }
      }
    }
    // Enrich creators of today's trending items with channel stats (subscribers, views), at most once a day each.
    try {
      const enriched = await enrichCreators(db, ctx);
      log.info("creators enriched", { count: enriched });
    } catch (err) {
      log.warn("creator enrichment failed", { error: err instanceof Error ? err.message : String(err) });
    }
    if (failures === 0) return { status: "succeeded", itemsIn, itemsNew };
    return { status: failures === attempts ? "failed" : "partial", itemsIn, itemsNew, error: `${failures} of ${attempts} chart requests failed` };
  });
  return json(200, { status });
});

async function enrichCreators(db: ReturnType<typeof serviceClient>, ctx: AdapterContext): Promise<number> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: creators, error } = await db.from("creators").select("id, external_id").eq("platform_id", "youtube").gte("last_seen_at", since).limit(500);
  if (error) throw new Error(error.message);
  const list = (creators ?? []) as { id: string; external_id: string }[];
  if (!list.length) return 0;
  const { data: recent } = await db.from("creator_observations").select("creator_id").in("creator_id", list.map((c) => c.id)).gte("observed_at", new Date(Date.now() - 20 * 3600_000).toISOString());
  const done = new Set(((recent ?? []) as { creator_id: string }[]).map((r) => r.creator_id));
  const todo = list.filter((c) => !done.has(c.id)).slice(0, 250);
  if (!todo.length) return 0;
  const stats = await fetchYoutubeChannelStats(todo.map((c) => c.external_id), ctx);
  const byExt = new Map(todo.map((c) => [c.external_id, c.id]));
  const now = new Date().toISOString();
  const rows = stats.filter((s) => byExt.has(s.channelId)).map((s) => ({
    creator_id: byExt.get(s.channelId), observed_at: now, followers: s.subscribers, total_views: s.views, video_count: s.videoCount,
    source_provider: "youtube", source_endpoint: "channels.list",
  }));
  if (rows.length) {
    const { error: e2 } = await db.from("creator_observations").insert(rows);
    if (e2) throw new Error(e2.message);
  }
  for (const s of stats) {
    const id = byExt.get(s.channelId);
    if (id && (s.avatarUrl || s.handle)) await db.from("creators").update({ avatar_url: s.avatarUrl, handle: s.handle }).eq("id", id);
  }
  return rows.length;
}
