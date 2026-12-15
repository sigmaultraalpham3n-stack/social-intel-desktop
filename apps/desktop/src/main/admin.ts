import type { AdminInventory, AdminIpcResponses, AdminLogEntry, InboxMessage, IpcChannel, MyStatus, SentMessage, PersonRecord, Records, RemovedRecord, Row, parseIpcRequest } from "@sid/validation";
import { db, friendlyRpcError } from "./backend";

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
  if (/^(Only the owner|Only 5|Add or remove|Write a title|Keep the title|Messages to everyone|Write them|Keep the message|There is no item|Use at|Only letters|Include at least|That name|That username)/.test(message)) throw new Error(message);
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
  return { isVip: d["isVip"] === true, vipPending: d["vipPending"] === true, isBeta: d["isBeta"] === true, vipPaidAt: str(d["vipPaidAt"]), vipCancelledAt: str(d["vipCancelledAt"]) };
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
  };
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
  "admin:inventory": async ({ userId }) => inventory(userId),
  "admin:give-item": async ({ userId, itemId }) => {
    const { error } = await db().rpc("admin_give_item", { p_user: userId, p_item: itemId });
    if (error) fail("inventory", error.message);
    return inventory(userId);
  },
  "admin:take-item": async ({ userId, itemId }) => {
    const { error } = await db().rpc("admin_take_item", { p_user: userId, p_item: itemId });
    if (error) fail("inventory", error.message);
    return inventory(userId);
  },
  "me:dismiss-message": async ({ id }) => {
    const { error } = await db().rpc("dismiss_message", { p_id: id });
    if (error) throw new Error(error.message);
    return myMessages();
  },
};
