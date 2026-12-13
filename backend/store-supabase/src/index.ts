import type { SupabaseClient } from "@supabase/supabase-js";
import type { BudgetGuard, CollectionStore, NormalizedBatch } from "@sid/integrations";
import type { JobStore } from "@sid/jobs";

function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export function supabaseBudgetGuard(db: SupabaseClient): BudgetGuard {
  return {
    async reserve(provider, endpoint, usd, units, jobRunId) {
      const id = check(
        await db.rpc("svc_budget_reserve", { p_provider: provider, p_endpoint: endpoint, p_est_cost: usd, p_units: units, p_job_run_id: jobRunId }),
        "budget reserve",
      ) as number | null;
      return id === null ? null : Number(id);
    },
    async settle(reservationId, actualUsd, succeeded) {
      check(await db.rpc("svc_budget_settle", { p_usage_id: reservationId, p_actual_cost: actualUsd, p_succeeded: succeeded }), "budget settle");
    },
  };
}

export function supabaseJobStore(db: SupabaseClient): JobStore {
  return {
    async monitoringEnabled() {
      const row = check(await db.from("app_state").select("value").eq("key", "monitoring_enabled").maybeSingle(), "read monitoring flag") as { value: unknown } | null;
      return row?.value !== false;
    },
    async start(job, platform, trigger) {
      const row = check(await db.from("job_runs").insert({ job, platform_id: platform, trigger }).select("id").single(), "start job") as { id: number };
      return Number(row.id);
    },
    async finish(runId, r) {
      check(
        await db.from("job_runs").update({
          status: r.status, items_in: r.itemsIn, items_new: r.itemsNew, error: r.error, next_run_at: r.nextRunAt, finished_at: new Date().toISOString(),
        }).eq("id", runId),
        "finish job",
      );
    },
    async recordSkipped(job, platform, trigger, status) {
      const now = new Date().toISOString();
      check(await db.from("job_runs").insert({ job, platform_id: platform, trigger, status, finished_at: now }), "record skipped job");
    },
  };
}

/** Upserts creators/items, appends observations, links hashtags. Source values are written unchanged. */
export function supabaseCollectionStore(db: SupabaseClient): CollectionStore {
  return {
    async saveBatch(input: NormalizedBatch) {
      // A provider can return the same item twice in one response; keep the first occurrence.
      const seen = new Set<string>();
      const batch = { ...input, items: input.items.filter((i) => !seen.has(i.externalId) && seen.add(i.externalId)) };
      const seenCreators = new Set<string>();
      batch.creators = input.creators.filter((c) => !seenCreators.has(c.externalId) && seenCreators.add(c.externalId));
      if (batch.items.length === 0) return { itemsIn: 0, itemsNew: 0 };
      const platform = batch.platform;
      const retention = platform === "youtube" ? "youtube_30d" : "standard";

      // Creators
      const creatorIds = new Map<string, string>();
      if (batch.creators.length > 0) {
        const toRow = (c: (typeof batch.creators)[number]) => ({
          platform_id: platform, external_id: c.externalId, handle: c.handle, display_name: c.displayName,
          profile_url: c.profileUrl, avatar_url: c.avatarUrl, last_seen_at: batch.observedAt,
        });
        // Partial creator records (e.g. from Twitch clips, which lack the login) only add creators we haven't
        // seen, so they never blank out a profile that a fuller source filled in.
        const full = batch.creators.filter((c) => !c.partial).map(toRow);
        const partial = batch.creators.filter((c) => c.partial).map(toRow);
        if (full.length) check(await db.from("creators").upsert(full, { onConflict: "owner_id,platform_id,external_id" }), "upsert creators");
        if (partial.length) {
          check(await db.from("creators").upsert(partial, { onConflict: "owner_id,platform_id,external_id", ignoreDuplicates: true }), "insert new creators");
        }
        const rows = check(
          await db.from("creators").select("id, external_id").eq("platform_id", platform).in("external_id", batch.creators.map((c) => c.externalId)),
          "read creator ids",
        ) as { id: string; external_id: string }[];
        for (const r of rows) creatorIds.set(r.external_id, r.id);
        const creatorObs = batch.creators
          .filter((c) => c.followers !== null || c.totalViews !== null || c.videoCount !== null)
          .map((c) => ({
            creator_id: creatorIds.get(c.externalId), observed_at: batch.observedAt, followers: c.followers,
            total_views: c.totalViews, video_count: c.videoCount, source_provider: batch.provider, source_endpoint: batch.endpoint,
          }));
        if (creatorObs.length) check(await db.from("creator_observations").insert(creatorObs), "insert creator observations");
      }

      // Which items are new?
      const externalIds = batch.items.map((i) => i.externalId);
      const existing = check(
        await db.from("content_items").select("external_id").eq("platform_id", platform).in("external_id", externalIds),
        "find existing items",
      ) as { external_id: string }[];
      const known = new Set(existing.map((e) => e.external_id));

      const itemRows = check(
        await db.from("content_items").upsert(
          batch.items.map((i) => ({
            platform_id: platform, content_type: i.contentType, external_id: i.externalId, url: i.url, title: i.title,
            description: i.description, thumbnail_url: i.thumbnailUrl,
            creator_id: i.creatorExternalId ? creatorIds.get(i.creatorExternalId) ?? null : null,
            published_at: i.publishedAt, duration_s: i.durationS, language: i.language, region: i.region,
            retention_class: retention, last_seen_at: batch.observedAt, category_hint: i.categoryHint,
          })),
          { onConflict: "owner_id,platform_id,external_id" },
        ).select("id, external_id"),
        "upsert items",
      ) as { id: string; external_id: string }[];
      const itemIds = new Map(itemRows.map((r) => [r.external_id, r.id]));

      check(
        await db.from("content_observations").insert(
          batch.items.map((i) => ({
            item_id: itemIds.get(i.externalId), observed_at: batch.observedAt, views: i.metrics.views, likes: i.metrics.likes,
            comments: i.metrics.comments, shares: i.metrics.shares, saves: i.metrics.saves, live_viewers: i.metrics.liveViewers,
            rank_position: i.rankPosition, source_provider: batch.provider, source_endpoint: batch.endpoint,
          })),
        ),
        "insert observations",
      );

      // Hashtags
      const tags = [...new Set(batch.items.flatMap((i) => i.hashtags.map((t) => t.toLowerCase())))];
      if (tags.length) {
        const tagRows = check(
          await db.from("hashtags").upsert(tags.map((tag) => ({ platform_id: platform, tag })), { onConflict: "owner_id,platform_id,tag" }).select("id, tag"),
          "upsert hashtags",
        ) as { id: number; tag: string }[];
        const tagIds = new Map(tagRows.map((r) => [r.tag, r.id]));
        const links = batch.items.flatMap((i) =>
          [...new Set(i.hashtags.map((t) => t.toLowerCase()))].map((t) => ({ item_id: itemIds.get(i.externalId), hashtag_id: tagIds.get(t) })),
        );
        if (links.length) check(await db.from("item_hashtags").upsert(links, { onConflict: "item_id,hashtag_id", ignoreDuplicates: true }), "link hashtags");
      }

      return { itemsIn: batch.items.length, itemsNew: batch.items.filter((i) => !known.has(i.externalId)).length };
    },
  };
}
