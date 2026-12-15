import { rolloutStage, type IpcChannel, type parseIpcRequest, type RolloutIpcResponses, type RolloutOverview, type RolloutPerson, type RolloutRelease, type Row } from "@sid/validation";
import { db, friendlyRpcError, invokeFunction } from "./backend";
import { compareVersions, RELEASE_REPO_NEW, type RolloutAnswer } from "./updater";

/**
 * Update rollout (migration 000060). Owner and co-owners: which versions are on the download page, who gets each one
 * and when. The database checks the caller on every call (admin_* raise for anyone else).
 */

type RolloutChannel = keyof RolloutIpcResponses & IpcChannel;
type Handler<C extends RolloutChannel> = (payload: ReturnType<typeof parseIpcRequest<C>>) => Promise<RolloutIpcResponses[C]>;

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

function fail(message: string): never {
  if (/^Only |^That is not|^Only people/.test(message)) throw new Error(message);
  throw new Error(friendlyRpcError("Updates", message));
}

/** For the updater: what this person may install. Null when signed out or before the backend has rollouts. */
export async function myUpdateCheck(current: string): Promise<RolloutAnswer | null> {
  const { data: s } = await db().auth.getSession();
  if (!s.session) return null;
  const { data, error } = await db().rpc("my_update_check", { p_current: current });
  if (error || !data || typeof data !== "object") return null;
  const d = data as Row;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  return { allowed: list(d["allowed"]), blocked: list(d["blocked"]) };
}

interface PageRelease { version: string; publishedAt: string | null; prerelease: boolean }

/** The download page's releases (public, no token). Admin-only screen, opened by hand, so GitHub's limit is no issue. */
async function pageReleases(): Promise<{ list: PageRelease[]; error: string | null }> {
  try {
    const res = await fetch(`https://api.github.com/repos/${RELEASE_REPO_NEW}/releases?per_page=30`, {
      headers: { accept: "application/vnd.github+json", "user-agent": "Trendscope-Desktop" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return { list: [], error: res.status === 403 ? "GitHub's hourly limit was reached; the list fills in again within the hour." : `The download page answered ${res.status}.` };
    const raw = (await res.json()) as Row[];
    const list = raw.filter((r) => r["draft"] !== true && typeof r["tag_name"] === "string")
      .map((r) => ({ version: String(r["tag_name"]).replace(/^v/, ""), publishedAt: str(r["published_at"]), prerelease: r["prerelease"] === true }))
      .filter((r) => VERSION_RE.test(r.version));
    return { list, error: null };
  } catch {
    return { list: [], error: "Couldn't reach the download page (offline?)." };
  }
}

export function mergeOverview(page: PageRelease[], d: Row, pageError: string | null, now = Date.now()): RolloutOverview {
  const people: RolloutPerson[] = (Array.isArray(d["people"]) ? (d["people"] as Row[]) : []).map((p) => ({
    userId: String(p["userId"]),
    email: String(p["email"] ?? ""),
    name: str(p["name"]),
    role: p["role"] === "owner" || p["role"] === "co_owner" ? p["role"] : "member",
    isBeta: p["isBeta"] === true,
    version: str(p["version"]),
    seenAt: str(p["seenAt"]),
  }));
  const rows = new Map((Array.isArray(d["rollouts"]) ? (d["rollouts"] as Row[]) : []).map((r) => [String(r["version"]), r]));
  const versions = new Set([...page.map((p) => p.version), ...rows.keys()]);
  const releases: RolloutRelease[] = [...versions].sort((a, b) => compareVersions(b, a)).map((version) => {
    const p = page.find((x) => x.version === version);
    const r = rows.get(version);
    const base = {
      version,
      publishedAt: p?.publishedAt ?? null,
      onPage: p ? !p.prerelease : null,
      betaAt: str(r?.["betaAt"]),
      everyoneAt: str(r?.["everyoneAt"]),
      paused: r?.["paused"] === true,
      note: str(r?.["note"]),
      people: Array.isArray(r?.["people"]) ? (r["people"] as unknown[]).map(String) : [],
      managed: !!r,
      githubPublic: typeof r?.["githubPublic"] === "boolean" ? (r["githubPublic"] as boolean) : null,
      githubSyncedAt: str(r?.["githubSyncedAt"]),
      githubError: str(r?.["githubError"]),
      updatedBy: str(r?.["updatedBy"]),
      updatedAt: str(r?.["updatedAt"]),
      running: people.filter((x) => x.version === version).length,
    };
    return { ...base, stage: rolloutStage(base, now) };
  });
  return { releases, people, betaTesters: Number(d["betaTesters"]) || 0, pageError };
}

export async function rolloutOverview(): Promise<RolloutOverview> {
  const [page, rpc] = await Promise.all([pageReleases(), db().rpc("admin_get_rollouts")]);
  if (rpc.error) fail(rpc.error.message);
  return mergeOverview(page.list, (rpc.data ?? {}) as Row, page.error);
}

export const rolloutHandlers: { [C in RolloutChannel]: Handler<C> } = {
  "rollout:get": async () => rolloutOverview(),
  "rollout:set": async ({ version, betaAt, everyoneAt, paused, note }) => {
    const { error } = await db().rpc("admin_set_rollout", { p_version: version, p_beta_at: betaAt, p_everyone_at: everyoneAt, p_paused: paused, p_note: note ?? null });
    if (error) fail(error.message);
    // Push a change for everyone (or a pause) to the download page now instead of within 10 minutes. Best effort.
    await invokeFunction("sync-releases", {}, 30_000).catch(() => undefined);
    return rolloutOverview();
  },
  "rollout:person": async ({ version, userId, add }) => {
    const { error } = await db().rpc("admin_rollout_person", { p_version: version, p_user: userId, p_add: add });
    if (error) fail(error.message);
    return rolloutOverview();
  },
  "rollout:sync": async () => {
    const res = await invokeFunction("sync-releases", {}, 30_000);
    const body = (await res.json().catch(() => ({}))) as Row;
    if (res.status === 404) throw new Error("Updates: needs the latest backend update (run the deploy step)");
    if (!res.ok && res.status !== 502) throw new Error(str(body["error"]) ?? `Sync failed (HTTP ${res.status})`);
    return {
      configured: body["configured"] !== false,
      message: str(body["error"]) ?? (body["configured"] === false ? "The download page isn't connected yet (USER_ACTIONS A41)." : null),
      overview: await rolloutOverview(),
    };
  },
};
