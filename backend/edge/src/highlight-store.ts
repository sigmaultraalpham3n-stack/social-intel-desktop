import type { SupabaseClient } from "@supabase/supabase-js";
import type { Highlight, HighlightSource } from "@sid/integrations";
import { check } from "./own-store";

/** Replaces an item's highlights from one source and records the check. */
export async function saveHighlights(
  db: SupabaseClient, itemId: string, source: HighlightSource, list: Highlight[], status: "found" | "none" | "unavailable" | "error",
): Promise<void> {
  const now = new Date().toISOString();
  check(await db.from("highlights").delete().eq("item_id", itemId).eq("source", source), "clear highlights");
  if (list.length) {
    check(await db.from("highlights").insert(list.map((h) => ({
      item_id: itemId, source, rank: h.rank, start_s: h.startS, end_s: h.endS, label: h.label ? h.label.slice(0, 300) : null,
      score: h.score, mentions: h.mentions, views: h.views, url: h.url, estimated: h.estimated, computed_at: now,
    }))), "insert highlights");
  }
  check(await db.from("highlight_checks").upsert(
    { item_id: itemId, source, checked_at: now, status: list.length ? "found" : status },
    { onConflict: "item_id,source" },
  ), "record highlight check");
}

/** content_items ids for external ids of one platform. */
export async function itemIds(db: SupabaseClient, platform: string, externalIds: string[]): Promise<Map<string, string>> {
  if (!externalIds.length) return new Map();
  const rows = check(await db.from("content_items").select("id, external_id").eq("platform_id", platform).in("external_id", externalIds), "read item ids") as { id: string; external_id: string }[];
  return new Map(rows.map((r) => [r.external_id, r.id]));
}
