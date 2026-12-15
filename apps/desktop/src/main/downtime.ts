import { CHANNEL_FEATURES, DOWNTIME_ALL, PROFILE_ACTION_FEATURES, featureLabel, pauseFor, type DowntimePause } from "@sid/shared";
import type { AdminLogEntry, DowntimeStatus, Row } from "@sid/validation";
import { db, friendlyRpcError } from "./backend";

/**
 * Downtime (migration 20261215140000). The owner and co-owners pause pages and features; the pauses live in Supabase so
 * every copy of the app picks them up within seconds, without an update. This file reads them for the renderer and
 * refuses paused IPC actions before they run, so a paused feature can't be used even from a page that was already open.
 */

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const CACHE_MS = 10_000;
let cache: { at: number; status: DowntimeStatus | null } | null = null;

export function parseDowntime(d: unknown): DowntimeStatus | null {
  if (!d || typeof d !== "object") return null;
  const r = d as Row;
  const paused = (Array.isArray(r["paused"]) ? (r["paused"] as Row[]) : [])
    .filter((p) => typeof p["feature"] === "string")
    .map((p) => ({ feature: String(p["feature"]), note: str(p["note"]), since: String(p["since"] ?? ""), by: str(p["by"]) }));
  return { isAdmin: r["isAdmin"] === true, paused };
}

/** What's paused now; null when offline or before the backend update (then nothing counts as paused). */
export async function downtimeStatus(maxAgeMs = 0): Promise<DowntimeStatus | null> {
  if (cache && Date.now() - cache.at <= maxAgeMs) return cache.status;
  try {
    const { data, error } = await db().rpc("downtime_status");
    const status = error ? null : parseDowntime(data);
    cache = { at: Date.now(), status };
    return status;
  } catch {
    return null;
  }
}

/** The feature an IPC request would use, or null if Downtime never blocks it. */
export function featureForRequest(channel: string, payload: unknown): string | null {
  if (channel === "profile:act") {
    const action = payload && typeof payload === "object" ? (payload as { action?: unknown }).action : undefined;
    return typeof action === "string" ? (PROFILE_ACTION_FEATURES[action] ?? null) : null;
  }
  return CHANNEL_FEATURES[channel] ?? null;
}

/** Pure, for tests: the pause blocking this request for this status, or null. Admins are never blocked. */
export function blockingPause(status: DowntimeStatus | null, channel: string, payload: unknown): DowntimePause | null {
  const feature = featureForRequest(channel, payload);
  if (!feature || !status || status.isAdmin || status.paused.length === 0) return null;
  const map = new Map(status.paused.map((p) => [p.feature, p]));
  return pauseFor(map, feature);
}

export function pausedError(feature: string, pause: DowntimePause): Error {
  const what = pause.feature === DOWNTIME_ALL ? "The app" : featureLabel(feature);
  return new Error(`${what} is being fixed right now and is paused for a moment. Please try again later.${pause.note ? ` Note: ${pause.note}` : ""}`);
}

/** Throws the "being fixed" message if this request's feature is paused (checked against pauses at most 10 s old). */
export async function guardDowntime(channel: string, payload: unknown): Promise<void> {
  const feature = featureForRequest(channel, payload);
  if (!feature) return;
  const pause = blockingPause(await downtimeStatus(CACHE_MS), channel, payload);
  if (pause) throw pausedError(feature, pause);
}

export async function setDowntime(feature: string, on: boolean, note?: string, label?: string): Promise<DowntimeStatus> {
  const { data, error } = await db().rpc("admin_set_downtime", { p_feature: feature, p_on: on, p_note: note ?? null, p_label: label ?? featureLabel(feature) });
  if (error) {
    if (/^(Only the owner|That isn't|Keep the note)/.test(error.message)) throw new Error(error.message);
    throw new Error(friendlyRpcError("Downtime", error.message));
  }
  const status = parseDowntime(data) ?? { isAdmin: true, paused: [] };
  cache = { at: Date.now(), status };
  return status;
}

export async function downtimeHistory(): Promise<AdminLogEntry[]> {
  const { data, error } = await db().rpc("admin_downtime_history", { p_limit: 300 });
  if (error) throw new Error(friendlyRpcError("Downtime history", error.message));
  return (Array.isArray(data) ? (data as Row[]) : []).map((l) => ({
    id: Number(l["id"]) || 0, at: String(l["at"]), actor: str(l["actor"]), targetId: null, target: null,
    action: String(l["action"]), detail: l["detail"] && typeof l["detail"] === "object" ? (l["detail"] as Record<string, unknown>) : {},
  }));
}

/** Forget the cached pauses (sign-in / sign-out change whether this login is an admin). */
export function clearDowntimeCache(): void {
  cache = null;
}
