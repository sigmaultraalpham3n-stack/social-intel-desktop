import { TwitchAdapter, runCollection, type AdapterContext, type CollectJob } from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseCollectionStore, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";

const SPEC: JobSpec = { name: "collect-twitch", platform: "twitch", everyMinutes: 60, respectsPause: true };

/** Clips change slowly; on the hourly schedule fetch them every 3rd hour. Manual refreshes always include them. */
export function includeClips(trigger: "schedule" | "manual", now: Date): boolean {
  return trigger === "manual" || now.getUTCHours() % 3 === 0;
}

serve(async (req) => {
  const log = logger("edge:collect-twitch");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });

  const adapter = new TwitchAdapter();
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const budget = supabaseBudgetGuard(db);
  const store = supabaseCollectionStore(db);

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    // English streams and clips only (US focus). Twitch has no country field, so language is the closest filter.
    const jobs: CollectJob[] = [{ platform: "twitch", kind: "top_streams", params: { pages: 2, focus: "us-en" } }];
    if (includeClips(trigger, new Date())) jobs.push({ platform: "twitch", kind: "top_clips", params: { games: 10, clipsPerGame: 40, hours: 24, focus: "us-en" } });
    let itemsIn = 0, itemsNew = 0;
    const errors: string[] = [];
    for (const job of jobs) {
      const r = await runCollection(adapter, job, ctx, budget, store, runId);
      if (r.status === "succeeded") { itemsIn += r.itemsIn; itemsNew += r.itemsNew; }
      else if (r.status === "failed") {
        errors.push(`${job.kind}: ${r.error.message}`);
        if (r.error.kind === "auth") return { status: "failed", itemsIn, itemsNew, error: r.error.message };
      }
    }
    if (errors.length === 0) return { status: "succeeded", itemsIn, itemsNew };
    return { status: errors.length === jobs.length ? "failed" : "partial", itemsIn, itemsNew, error: errors.join("; ") };
  });
  return json(200, { status });
});
