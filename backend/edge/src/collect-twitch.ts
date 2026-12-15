import { TwitchAdapter, runCollection, type AdapterContext, type CollectJob } from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseCollectionStore, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";

const SPEC: JobSpec = { name: "collect-twitch", platform: "twitch", everyMinutes: 60, respectsPause: true };

/** Clips change slowly; on the hourly schedule fetch them every 2nd hour. Manual refreshes always include them. */
export function includeClips(trigger: "schedule" | "manual", now: Date): boolean {
  return trigger === "manual" || now.getUTCHours() % 2 === 0;
}

/**
 * How much of Twitch each run reads (2026-12-15, "scan more"). Helix is free and only rate-limited (800 points a minute
 * for an app token; this is about 30 calls a run). Up from 3 pages of streams and 10 games x 40 clips.
 */
export const TWITCH_SCAN = { streamPages: 8, clipGames: 20, clipsPerGame: 60, clipHours: 24 } as const;

serve(async (req) => {
  const log = logger("edge:collect-twitch");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });
  // {"full": true} (sent by the Discover reset) also fetches clips, whatever the hour.
  const body = (await req.json().catch(() => null)) as { full?: unknown } | null;
  const full = body?.full === true;

  const adapter = new TwitchAdapter();
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const budget = supabaseBudgetGuard(db);
  const store = supabaseCollectionStore(db);

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    // English streams and clips only (North America focus). Twitch has no country field, so language and tags are the
    // closest filter. Eight pages (the top 800 English streams) because the stricter filter leaves fewer of them.
    const s = TWITCH_SCAN;
    const jobs: CollectJob[] = [{ platform: "twitch", kind: "top_streams", params: { pages: s.streamPages, focus: "na-en" } }];
    if (full || includeClips(trigger, new Date())) {
      jobs.push({ platform: "twitch", kind: "top_clips", params: { games: s.clipGames, clipsPerGame: s.clipsPerGame, hours: s.clipHours, focus: "na-en" } });
    }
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
