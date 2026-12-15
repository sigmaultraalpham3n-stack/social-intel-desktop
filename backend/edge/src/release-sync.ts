/**
 * Decides what the download page (GitHub Releases of the public "trendscope" repo) should look like for the update
 * rollout (migration 000060). A version that is out for everyone is a normal release, and the newest of those is the
 * "latest" release (what copies of the app before rollout controls and the website's download link use). Everything
 * else that has a rollout row stays a pre-release. Releases without a rollout row are left as they are.
 */
export interface GhRelease { id: number; tag_name: string; prerelease: boolean; draft: boolean }
export interface RolloutWant { version: string; public: boolean }
export interface SyncChange { id: number; version: string; prerelease: boolean }
export interface SyncPlan {
  /** Releases whose pre-release flag must change. */
  changes: SyncChange[];
  /** The release that should be marked latest (null: no normal release at all). */
  latest: { id: number; version: string } | null;
  /** Whether each rollout version is shown to everyone after the changes (false for a version with no release yet). */
  state: Record<string, boolean | null>;
}

const VERSION_RE = /^v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})$/;
export const versionOf = (tag: string): string | null => {
  const m = VERSION_RE.exec(tag);
  return m ? `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}` : null;
};
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function planSync(releases: GhRelease[], rollouts: RolloutWant[]): SyncPlan {
  const want = new Map(rollouts.map((r) => [r.version, r.public]));
  const changes: SyncChange[] = [];
  const state: Record<string, boolean | null> = Object.fromEntries(rollouts.map((r) => [r.version, null]));
  let latest: SyncPlan["latest"] = null;
  for (const r of releases) {
    const version = versionOf(r.tag_name);
    if (r.draft || !version) continue;
    const isPublic = want.has(version) ? want.get(version) === true : !r.prerelease;
    if (r.prerelease === isPublic) changes.push({ id: r.id, version, prerelease: !isPublic });
    if (want.has(version)) state[version] = isPublic;
    if (isPublic && (!latest || compareVersions(version, latest.version) > 0)) latest = { id: r.id, version };
  }
  return { changes, latest, state };
}
