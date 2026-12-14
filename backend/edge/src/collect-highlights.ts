import {
  AdapterError, TwitchAdapter, clipHighlights, commentHighlights, fetchTopComments, type AdapterContext, type TwTrackedClip,
} from "@sid/integrations";
import { runJob, type JobSpec } from "@sid/jobs";
import { supabaseBudgetGuard, supabaseJobStore } from "@sid/store-supabase";
import { authorize, env, json, logger, serve, serviceClient } from "./runtime";
import { check } from "./own-store";
import { saveHighlights } from "./highlight-store";

/**
 * Highlights for the videos and streams people are watching most (every 6 h):
 *   YouTube: timestamps quoted in the top 100 comments of tracked accounts' recent videos and of the top trending
 *            long videos (≥ 4 min). 1 quota unit per video, at most 60 videos per run, each re-checked after 20 h.
 *   Twitch:  clips made during the top 25 trending live streams, placed at their offset in the stream.
 * Tracked Twitch channels get their clip highlights from collect-tracked.
 */
const SPEC: JobSpec = { name: "collect-highlights", platform: null, everyMinutes: 360, respectsPause: true };
const MAX_YOUTUBE = 60;
const MAX_TWITCH = 25;
const MIN_LENGTH_S = 240;

interface Candidate { item_id: string; external_id: string; duration_s: number | null; published_at: string | null; creator_ext: string | null }

serve(async (req) => {
  const log = logger("edge:collect-highlights");
  const db = serviceClient();
  const trigger = await authorize(req, db);
  if (!trigger) return json(401, { error: "unauthorized" });
  const ctx: AdapterContext = { log, fetch, now: () => new Date(), secret: async (name) => env(name) ?? null };
  const budget = supabaseBudgetGuard(db);
  const twitch = new TwitchAdapter();

  const status = await runJob(SPEC, trigger, supabaseJobStore(db), log, async (runId) => {
    let found = 0;
    const errors: string[] = [];
    const recentlyChecked = async (source: string, ids: string[], hours: number) => {
      if (!ids.length) return new Set<string>();
      const rows = check(await db.from("highlight_checks").select("item_id").eq("source", source).in("item_id", ids)
        .gte("checked_at", new Date(Date.now() - hours * 3600_000).toISOString()), "read checks") as { item_id: string }[];
      return new Set(rows.map((r) => r.item_id));
    };

    // ---------------- YouTube: tracked accounts first, then top trending long videos.
    const tracked = check(await db.from("tracked_accounts").select("creator_id").eq("platform_id", "youtube").not("creator_id", "is", null), "read tracked") as { creator_id: string }[];
    const since = new Date(Date.now() - 14 * 86400_000).toISOString();
    const fromTracked = tracked.length
      ? check(await db.from("content_items").select("id, external_id, duration_s, published_at")
          .eq("platform_id", "youtube").eq("content_type", "video").in("creator_id", [...new Set(tracked.map((t) => t.creator_id))])
          .gte("duration_s", MIN_LENGTH_S).gte("published_at", since).order("published_at", { ascending: false }).limit(40), "read tracked videos") as { id: string; external_id: string; duration_s: number | null; published_at: string | null }[]
      : [];
    const trending = check(await db.from("v_trending_items").select("item_id, url, duration_s, published_at")
      .eq("platform_id", "youtube").eq("content_type", "video").gte("duration_s", MIN_LENGTH_S)
      .order("score", { ascending: false }).limit(60), "read trending videos") as { item_id: string; url: string; duration_s: number | null; published_at: string | null }[];
    const yt = new Map<string, Candidate>();
    for (const v of fromTracked) yt.set(v.id, { item_id: v.id, external_id: v.external_id, duration_s: v.duration_s, published_at: v.published_at, creator_ext: null });
    for (const v of trending) {
      const id = /[?&]v=([A-Za-z0-9_-]{6,20})/.exec(v.url)?.[1];
      if (id && !yt.has(v.item_id)) yt.set(v.item_id, { item_id: v.item_id, external_id: id, duration_s: v.duration_s, published_at: v.published_at, creator_ext: null });
    }
    const ytSkip = await recentlyChecked("youtube_comments", [...yt.keys()], 20);
    const ytTodo = [...yt.values()].filter((c) => !ytSkip.has(c.item_id)).slice(0, MAX_YOUTUBE);
    for (const c of ytTodo) {
      const reservation = await budget.reserve("youtube", "commentThreads.list", 0, 1, runId);
      try {
        const comments = await fetchTopComments(c.external_id, ctx);
        if (reservation !== null) await budget.settle(reservation, 0, true);
        const list = comments ? commentHighlights(c.external_id, comments, c.duration_s) : [];
        await saveHighlights(db, c.item_id, "youtube_comments", list, comments === null ? "unavailable" : "none");
        found += list.length;
      } catch (err) {
        if (reservation !== null) await budget.settle(reservation, null, false).catch(() => undefined);
        errors.push(`youtube ${c.external_id}: ${err instanceof Error ? err.message : String(err)}`);
        // Out of quota or a bad key: every further call would fail too.
        if (err instanceof AdapterError && (err.kind === "auth" || err.kind === "rate_limited")) break;
      }
    }

    // ---------------- Twitch: clips from the top trending live streams.
    const streams = check(await db.from("v_trending_items").select("item_id, creator_id, published_at")
      .eq("platform_id", "twitch").eq("content_type", "livestream").order("score", { ascending: false }).limit(MAX_TWITCH * 2), "read trending streams") as { item_id: string; creator_id: string | null; published_at: string | null }[];
    const creatorIds = [...new Set(streams.map((s) => s.creator_id).filter((x): x is string => Boolean(x)))];
    const creators = creatorIds.length
      ? new Map((check(await db.from("creators").select("id, external_id").in("id", creatorIds), "read creators") as { id: string; external_id: string }[]).map((c) => [c.id, c.external_id]))
      : new Map<string, string>();
    const twSkip = await recentlyChecked("twitch_clips", streams.map((s) => s.item_id), 2);
    const twTodo = streams.filter((s) => s.creator_id && creators.has(s.creator_id) && s.published_at && !twSkip.has(s.item_id)).slice(0, MAX_TWITCH);
    for (const s of twTodo) {
      const reservation = await budget.reserve("twitch", "helix:clips", 0, 1, runId);
      try {
        const page = await twitch.helixGet<TwTrackedClip>(ctx, "/clips", new URLSearchParams({ broadcaster_id: creators.get(s.creator_id!)!, started_at: s.published_at!, first: "50" }));
        if (reservation !== null) await budget.settle(reservation, 0, true);
        const list = clipHighlights((page.data ?? []).filter((c) => c.id && c.url).map((c) => ({
          id: c.id, url: c.url, title: c.title ?? null, views: typeof c.view_count === "number" ? c.view_count : null,
          durationS: typeof c.duration === "number" ? c.duration : null, vodOffset: typeof c.vod_offset === "number" ? c.vod_offset : null,
          videoId: c.video_id ? c.video_id : null, createdAt: c.created_at ?? null,
        })), { streamStartedAt: s.published_at });
        await saveHighlights(db, s.item_id, "twitch_clips", list, "none");
        found += list.length;
      } catch (err) {
        if (reservation !== null) await budget.settle(reservation, null, false).catch(() => undefined);
        errors.push(`twitch ${s.item_id}: ${err instanceof Error ? err.message : String(err)}`);
        if (err instanceof AdapterError && err.kind === "auth") break;
      }
    }

    const checked = ytTodo.length + twTodo.length;
    log.info("highlights", { checked, found, youtube: ytTodo.length, twitch: twTodo.length });
    if (!errors.length) return { status: "succeeded", itemsIn: found, itemsNew: 0 };
    return { status: errors.length >= checked ? "failed" : "partial", itemsIn: found, itemsNew: 0, error: errors.slice(0, 5).join("; ") };
  });
  return json(200, { status });
});
