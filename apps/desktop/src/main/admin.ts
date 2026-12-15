import type { AdminIpcResponses, AdminLogEntry, IpcChannel, MyStatus, PersonRecord, Records, RemovedRecord, Row, parseIpcRequest } from "@sid/validation";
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
  if (/^Only the owner|Add or remove/.test(message)) throw new Error(message);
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
};
