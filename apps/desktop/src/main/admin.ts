import { shell } from "electron";
import { SOCIAL_BY_ID, type SocialPlatform } from "@sid/shared";
import type { AdminInventory, AdminIpcResponses, CommunityLinks, BulkGiveResult, VipOffer, VipPayment, AdminLogEntry, InboxMessage, IpcChannel, MyStatus, SentMessage, PersonRecord, Records, RemovedRecord, Row, parseIpcRequest } from "@sid/validation";
import { db, friendlyRpcError } from "./backend";
import { downtimeHistory, downtimeStatus, setDowntime } from "./downtime";

/**
 * Owner and co-owner tools (Records tab, strikes, VIP, beta, private notes; migration 000050). The database checks the
 * caller on every call (get_records / admin_* raise for anyone else), so these functions only shape the data.
 */

type AdminChannel = keyof AdminIpcResponses & IpcChannel;
type Handler<C extends AdminChannel> = (payload: ReturnType<typeof parseIpcRequest<C>>) => Promise<AdminIpcResponses[C]>;

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const ROLES = ["owner", "co_owner", "member", "pending"] as const;

/** Errors raised by the database are written for people ("Only the owner can …"); pass those through as-is. */
function fail(what: string, message: string): never {
  if (/^(Only the owner|Only 5|Add or remove|Write a title|Keep the title|Messages to everyone|Write them|Keep the message|There is no item|Pick at least|Pick up to|Use at|Only letters|Include at least|That name|That username|That @|Paste the full)/.test(message)) throw new Error(message);
  throw new Error(friendlyRpcError(what, message));
}

export function toPerson(r: Row): PersonRecord {
  const role = ROLES.find((x) => x === r["role"]) ?? "member";
  return {
    userId: String(r["userId"]),
    email: String(r["email"] ?? ""),
    role,
    name: str(r["name"]),
    username: str(r["username"]),
    handle: str(r["handle"]),
    usernames: Array.isArray(r["usernames"]) ? (r["usernames"] as unknown[]).filter((x): x is string => typeof x === "string") : [],
    joinedAt: String(r["joinedAt"] ?? ""),
    approvedAt: str(r["approvedAt"]),
    addedBy: str(r["addedBy"]),
    lastSignInAt: str(r["lastSignInAt"]),
    lastUsedAt: str(r["lastUsedAt"]),
    activeMinutes: num(r["activeMinutes"]),
    daysUsed: num(r["daysUsed"]),
    requestNote: str(r["requestNote"]),
    isVip: r["isVip"] === true,
    vipPending: r["vipPending"] === true,
    vipPaidAt: str(r["vipPaidAt"]),
    vipGrantedAt: str(r["vipGrantedAt"]),
    vipGrantedBy: str(r["vipGrantedBy"]),
    vipCancelledAt: str(r["vipCancelledAt"]),
    isBeta: r["isBeta"] === true,
    strikes: num(r["strikes"]),
    note: str(r["note"]),
    canManage: r["canManage"] === true,
    perksByRole: r["perksByRole"] === true,
    locked: r["locked"] === true,
    trackedAccounts: num(r["trackedAccounts"]),
    youtube: str(r["youtube"]),
    saved: num(r["saved"]),
    feedback: num(r["feedback"]),
    logCount: num(r["logCount"]),
  };
}

export async function records(): Promise<Records> {
  const { data, error } = await db().rpc("get_records");
  if (error) fail("records", error.message);
  const d = (data ?? {}) as Row;
  const people = Array.isArray(d["people"]) ? (d["people"] as Row[]).map(toPerson) : [];
  const removed: RemovedRecord[] = Array.isArray(d["removed"]) ? (d["removed"] as Row[]).map((r) => ({
    userId: String(r["userId"]), email: str(r["email"]), removedAt: String(r["removedAt"]), removedBy: str(r["removedBy"]),
    action: r["action"] === "deny" ? "deny" : "remove",
  })) : [];
  return { people, removed };
}

export async function adminLog(userId?: string, limit?: number): Promise<AdminLogEntry[]> {
  const { data, error } = await db().rpc("get_admin_log", { p_user: userId ?? null, p_limit: limit ?? 200 });
  if (error) fail("records", error.message);
  return (Array.isArray(data) ? (data as Row[]) : []).map((l) => ({
    id: num(l["id"]), at: String(l["at"]), actor: str(l["actor"]), targetId: str(l["targetId"]), target: str(l["target"]),
    action: String(l["action"]), detail: l["detail"] && typeof l["detail"] === "object" ? (l["detail"] as Record<string, unknown>) : {},
  }));
}

export async function myStatus(): Promise<MyStatus | null> {
  const { data, error } = await db().rpc("my_status");
  if (error || !data || typeof data !== "object") return null;
  const d = data as Row;
  return { isVip: d["isVip"] === true, vipPending: d["vipPending"] === true, isBeta: d["isBeta"] === true, vipPaidAt: str(d["vipPaidAt"]), vipCancelledAt: str(d["vipCancelledAt"]), byRole: d["byRole"] === true };
}

const KINDS = ["broadcast", "direct", "rename"] as const;
const kind = (v: unknown) => KINDS.find((k) => k === v) ?? "direct";

export async function sentMessages(): Promise<SentMessage[]> {
  const { data, error } = await db().rpc("admin_list_messages", { p_limit: 100 });
  if (error) fail("messages", error.message);
  return (Array.isArray(data) ? (data as Row[]) : []).map((m) => ({
    id: num(m["id"]), createdAt: String(m["createdAt"]), from: str(m["from"]), kind: kind(m["kind"]), targetId: str(m["targetId"]), target: str(m["target"]),
    title: String(m["title"] ?? ""), body: String(m["body"] ?? ""), endedAt: str(m["endedAt"]), seen: num(m["seen"]), dismissed: num(m["dismissed"]), audience: num(m["audience"]),
  }));
}

/** The signed-in person's messages; [] before the backend update or when offline (the Overview just shows none). */
export async function myMessages(): Promise<InboxMessage[]> {
  const { data, error } = await db().rpc("my_messages");
  if (error || !Array.isArray(data)) return [];
  return (data as Row[]).map((m) => ({
    id: num(m["id"]), createdAt: String(m["createdAt"]), from: str(m["from"]), kind: kind(m["kind"]),
    title: String(m["title"] ?? ""), body: String(m["body"] ?? ""), seenBefore: m["seenBefore"] === true,
  }));
}

export async function inventory(userId: string): Promise<AdminInventory> {
  const { data, error } = await db().rpc("admin_inventory", { p_user: userId });
  if (error) fail("inventory", error.message);
  const d = (data ?? {}) as Row;
  return {
    items: (Array.isArray(d["items"]) ? (d["items"] as Row[]) : []).map((i) => ({
      itemId: String(i["itemId"]), kind: i["kind"] === "theme" ? "theme" : "banner", source: String(i["source"] ?? ""), name: String(i["name"] ?? i["itemId"]),
      rarity: String(i["rarity"] ?? ""), grantedAt: String(i["grantedAt"] ?? ""), grantedBy: str(i["grantedBy"]), revokedAt: str(i["revokedAt"]), revokedBy: str(i["revokedBy"]),
    })),
    bannerId: str(d["bannerId"]), themeId: str(d["themeId"]), canManage: d["canManage"] === true,
    perksByRole: d["perksByRole"] === true, catalogSize: num(d["catalogSize"]),
  };
}

const SKIP = ["owner", "has_everything", "not_allowed"] as const;
/** Many items to many people in one database call (it checks and logs every person). */
export async function bulkGive(userIds: string[], itemIds: string[]): Promise<BulkGiveResult> {
  const { data, error } = await db().rpc("admin_bulk_give", { p_users: userIds, p_items: itemIds });
  if (error) fail("items", error.message);
  return parseBulkGive((data ?? {}) as Row);
}
/** Pure, for tests. */
export function parseBulkGive(d: Row): BulkGiveResult {
  return {
    people: num(d["people"]), given: num(d["given"]), alreadyHad: num(d["alreadyHad"]),
    skipped: (Array.isArray(d["skipped"]) ? (d["skipped"] as Row[]) : []).map((x) => ({
      userId: String(x["userId"]), reason: SKIP.find((r) => r === x["reason"]) ?? "not_allowed",
    })),
  };
}

export async function vipOffer(): Promise<VipOffer | null> {
  const { data, error } = await db().rpc("vip_offer");
  if (error || !data || typeof data !== "object") return null;
  const d = data as Row;
  return { paymentLink: str(d["paymentLink"]), manageLink: str(d["manageLink"]), priceCents: num(d["priceCents"]) || 299 };
}

/** Only https links on the provider's page are opened (the database also checks the stored link). */
const safeHttps = (u: string) => { try { return new URL(u).protocol === "https:"; } catch { return false; } };

/**
 * Opens the payment page in the browser with this login's id (so the payment is matched to them even if they type
 * another email) and their email filled in. Stripe Payment Links read client_reference_id and prefilled_email.
 */
export async function vipCheckout(): Promise<{ opened: boolean }> {
  const offer = await vipOffer();
  const { data } = await db().auth.getSession();
  const user = data.session?.user;
  if (!offer?.paymentLink || !user || !safeHttps(offer.paymentLink)) return { opened: false };
  const url = new URL(offer.paymentLink);
  url.searchParams.set("client_reference_id", user.id);
  if (user.email) url.searchParams.set("prefilled_email", user.email);
  await shell.openExternal(url.toString());
  return { opened: true };
}

/**
 * Discord + TikTok / YouTube / Instagram links. public_links works signed out (sign-in screen); before that
 * migration is deployed, fall back to community_links (signed in, Discord only).
 */
export async function communityLinks(): Promise<CommunityLinks | null> {
  let { data, error } = await db().rpc("public_links");
  if (error) ({ data, error } = await db().rpc("community_links"));
  if (error || !data || typeof data !== "object") return null;
  const r = data as Row;
  const ok = (p: SocialPlatform, k: string) => { const v = str(r[k]); return v && SOCIAL_BY_ID.get(p)!.re.test(v) ? v : null; };
  return { discordInvite: ok("discord", "discordInvite"), tiktok: ok("tiktok", "tiktok"), youtube: ok("youtube", "youtube"), instagram: ok("instagram", "instagram") };
}

export async function vipPayments(userId?: string): Promise<VipPayment[]> {
  const { data, error } = await db().rpc("admin_vip_payments", { p_user: userId ?? null, p_limit: 200 });
  if (error) fail("payments", error.message);
  const KINDS = ["paid", "renewed", "cancelled", "refunded"] as const;
  return (Array.isArray(data) ? (data as Row[]) : []).map((p) => ({
    id: num(p["id"]), at: String(p["at"]), userId: str(p["userId"]), email: str(p["email"]), username: str(p["username"]),
    kind: KINDS.find((k) => k === p["kind"]) ?? "paid", amountCents: p["amountCents"] === null ? null : num(p["amountCents"]), currency: str(p["currency"]),
    matched: p["matched"] === true, provider: String(p["provider"] ?? "stripe"),
  }));
}

export const adminHandlers: { [C in AdminChannel]: Handler<C> } = {
  "admin:records": async () => records(),
  "admin:log": async ({ userId, limit }) => adminLog(userId, limit),
  "admin:set-flags": async ({ userId, vip, beta }) => {
    const { error } = await db().rpc("admin_set_flags", { p_user: userId, p_vip: vip ?? null, p_beta: beta ?? null });
    if (error) fail("VIP / beta", error.message);
    return records();
  },
  "admin:strike": async ({ userId, delta, reason }) => {
    const { data, error } = await db().rpc("admin_strike", { p_user: userId, p_delta: delta, p_reason: reason ?? null });
    if (error) fail("strikes", error.message);
    return { strikes: num(data) };
  },
  "admin:set-note": async ({ userId, note }) => {
    const { error } = await db().rpc("admin_set_note", { p_user: userId, p_note: note });
    if (error) fail("note", error.message);
    return { saved: true };
  },
  "me:status": async () => myStatus(),
  "admin:messages": async () => sentMessages(),
  "admin:send-message": async ({ userId, title, body }) => {
    const { error } = await db().rpc("admin_send_message", { p_target: userId, p_title: title, p_body: body });
    if (error) fail("message", error.message);
    return sentMessages();
  },
  "admin:end-message": async ({ id }) => {
    const { error } = await db().rpc("admin_end_message", { p_id: id });
    if (error) fail("message", error.message);
    return sentMessages();
  },
  "me:messages": async () => myMessages(),
  "admin:rename": async ({ userId, name, message }) => {
    const { data, error } = await db().rpc("admin_rename", { p_user: userId, p_name: name, p_message: message });
    if (error) fail("username", error.message);
    return { username: String(data ?? name) };
  },
  "admin:set-handle": async ({ userId, handle, message }) => {
    const { data, error } = await db().rpc("admin_set_handle", { p_user: userId, p_handle: handle, p_message: message });
    if (error) fail("@ handle", error.message);
    return { handle: String(data ?? handle) };
  },
  "admin:inventory": async ({ userId }) => inventory(userId),
  "vip:offer": async () => vipOffer(),
  "vip:checkout": async () => vipCheckout(),
  "vip:manage": async () => {
    const o = await vipOffer();
    if (!o?.manageLink || !safeHttps(o.manageLink)) return { opened: false };
    await shell.openExternal(o.manageLink);
    return { opened: true };
  },
  "admin:vip-links": async ({ paymentLink, manageLink }) => {
    const { error } = await db().rpc("admin_set_vip_links", { p_payment: paymentLink, p_manage: manageLink });
    if (error) fail("payment link", error.message);
    return vipOffer();
  },
  "admin:vip-payments": async ({ userId }) => vipPayments(userId),
  "community:links": async () => communityLinks(),
  "community:open-discord": async () => {
    // Only a real Discord invite is ever opened (checked here, in the database and when it was saved).
    const l = await communityLinks();
    if (!l?.discordInvite) return { opened: false };
    await shell.openExternal(l.discordInvite);
    return { opened: true };
  },
  "community:open-social": async ({ platform }) => {
    // Only a link that matches that platform's shape is ever opened (checked here, in the database and when saved).
    const l = await communityLinks();
    const url = l ? { discord: l.discordInvite, tiktok: l.tiktok, youtube: l.youtube, instagram: l.instagram }[platform] : null;
    if (!url) return { opened: false };
    await shell.openExternal(url);
    return { opened: true };
  },
  "admin:social-link": async ({ platform, link }) => {
    const { error } = await db().rpc("admin_set_social_link", { p_platform: platform, p_link: link });
    if (error) fail("social link", error.message);
    return communityLinks();
  },
  "admin:discord-invite": async ({ link }) => {
    const { error } = await db().rpc("admin_set_discord_invite", { p_link: link });
    if (error) fail("Discord link", error.message);
    return communityLinks();
  },
  "admin:give-item": async ({ userId, itemId }) => {
    const { error } = await db().rpc("admin_give_item", { p_user: userId, p_item: itemId });
    if (error) fail("inventory", error.message);
    return inventory(userId);
  },
  "admin:bulk-give": async ({ userIds, itemIds }) => bulkGive(userIds, itemIds),
  "admin:take-item": async ({ userId, itemId }) => {
    const { error } = await db().rpc("admin_take_item", { p_user: userId, p_item: itemId });
    if (error) fail("inventory", error.message);
    return inventory(userId);
  },
  "downtime:status": async () => downtimeStatus(),
  "admin:set-downtime": async ({ feature, on, note, label }) => setDowntime(feature, on, note, label),
  "admin:downtime-history": async () => downtimeHistory(),
  "me:dismiss-message": async ({ id }) => {
    const { error } = await db().rpc("dismiss_message", { p_id: id });
    if (error) throw new Error(error.message);
    return myMessages();
  },
};
