import { YoutubeAdapter, runCollection, type AdapterContext, type CollectJob } from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseCollectionStore, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";

/** YouTube video categories collected each run (in addition to the overall chart). Ids are YouTube's own. */
export const YOUTUBE_CATEGORIES: Record<string, string> = {
  "10": "Music", "17": "Sports", "20": "Gaming", "22": "People & Blogs", "23": "Comedy", "24": "Entertainment",
  "25": "News & Politics", "26": "Howto & Style", "27": "Education", "28": "Science & Technology", "1": "Film & Animation",
  "2": "Autos & Vehicles", "15": "Pets & Animals", "19": "Travel & Events",
};

const SPEC: JobSpec = { name: "collect-youtube", platform: "youtube", everyMinutes: 180, respectsPause: true };

serve(async (req) => {
  const log = logger("edge:collect-youtube");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });

  const { data: regionRow } = await db.from("app_state").select("value").eq("key", "youtube_regions").maybeSingle();
  const regions = Array.isArray(regionRow?.value) ? (regionRow.value as string[]) : ["US"];

  const adapter = new YoutubeAdapter();
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const budget = supabaseBudgetGuard(db);
  const store = supabaseCollectionStore(db);

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    let itemsIn = 0, itemsNew = 0, failures = 0, attempts = 0;
    for (const regionCode of regions) {
      const jobs: CollectJob[] = [
        { platform: "youtube", kind: "charts", params: { regionCode } },
        ...Object.keys(YOUTUBE_CATEGORIES).map((videoCategoryId) => ({ platform: "youtube" as const, kind: "charts", params: { regionCode, videoCategoryId } })),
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
    if (failures === 0) return { status: "succeeded", itemsIn, itemsNew };
    return { status: failures === attempts ? "failed" : "partial", itemsIn, itemsNew, error: `${failures} of ${attempts} chart requests failed` };
  });
  return json(200, { status });
});
