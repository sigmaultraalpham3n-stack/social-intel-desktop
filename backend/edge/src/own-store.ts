import type { SupabaseClient } from "@supabase/supabase-js";

/** Shared writes for own-account collection. All rows are owner-stamped by column defaults. */
export function check<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export async function upsertAccount(db: SupabaseClient, row: {
  platform_id: string; external_id: string; handle: string | null; scopes: string[]; vault_secret_name?: string | null; status?: string;
}): Promise<string> {
  const data = check(await db.from("connected_accounts").upsert(
    { ...row, status: row.status ?? "active", last_sync_at: new Date().toISOString(), authorization_checked_at: new Date().toISOString() },
    { onConflict: "owner_id,platform_id,external_id" },
  ).select("id").single(), "upsert account") as { id: string };
  return data.id;
}

export interface OwnItem {
  external_id: string; content_type: string; url: string; title: string | null; thumbnail_url: string | null;
  published_at: string | null; duration_s: number | null;
  views: number | null; likes: number | null; comments: number | null; shares: number | null;
}

export async function storeOwnContent(db: SupabaseClient, accountId: string, platform: string, retention: string, items: OwnItem[], observedAt: string) {
  if (!items.length) return;
  const rows = check(await db.from("content_items").upsert(
    items.map((i) => ({
      platform_id: platform, external_id: i.external_id, content_type: i.content_type, url: i.url, title: i.title,
      thumbnail_url: i.thumbnail_url, published_at: i.published_at, duration_s: i.duration_s, retention_class: retention, last_seen_at: observedAt,
    })),
    { onConflict: "owner_id,platform_id,external_id" },
  ).select("id, external_id"), "upsert own items") as { id: string; external_id: string }[];
  const ids = new Map(rows.map((r) => [r.external_id, r.id]));
  check(await db.from("own_content_observations").insert(items.map((i) => ({
    account_id: accountId, item_id: ids.get(i.external_id), observed_at: observedAt,
    views: i.views, likes: i.likes, comments: i.comments, shares: i.shares,
  }))), "insert own observations");
}
