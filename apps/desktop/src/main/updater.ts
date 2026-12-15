import { app, shell } from "electron";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { UpdateInfo } from "@sid/validation";
import { markQuitting } from "./background";

/**
 * Online updates from the public download page (GitHub Releases of the "trendscope" repo, formerly social-intel-download).
 * Each release carries Trendscope-Setup-<version>.exe and latest.json ({ version, file, sha512, size }) written by
 * the release workflow. The app was called "Social Intel" before 0.2.1, so releases also carry an identical copy named
 * SocialIntel-Setup-<version>.exe (and latest.json names that copy) for copies still on 0.2.0; both copies have the
 * same bytes and checksum, so either name is accepted here. The app downloads the installer only from that repository's release URLs, checks its SHA-512
 * against latest.json, and only then runs it. Nothing comes from the renderer.
 * Update rollout (migration 000060): the owner and co-owners choose who gets each version first (beta testers,
 * hand-picked people, then everyone). Held versions are pre-releases on the download page; the backend tells each
 * signed-in copy which of them it may take (see updateCandidates).
 */
export const RELEASE_REPO = "sigmaultraalpham3n-stack/social-intel-download";
/**
 * The download repository may be renamed to match the app's new name. GitHub redirects the old name, but release
 * download links then carry the new name, so both names are trusted. Releases are looked up under the new name first,
 * then the old one, so updates keep working before and after the rename.
 */
export const RELEASE_REPO_NEW = "sigmaultraalpham3n-stack/trendscope";
const DOWNLOAD_PREFIXES = [RELEASE_REPO_NEW, RELEASE_REPO].map((r) => `https://github.com/${r}/releases/download/`);
const isOfficial = (url: string | undefined): url is string => !!url && DOWNLOAD_PREFIXES.some((p) => url.startsWith(p));
const VERSION_RE = /^\d+\.\d+\.\d+$/;
/** The app's old name lives on in a few places nobody sees, so existing installs keep working after the rename. */
export const LEGACY_DATA_FOLDER = "Social Intel";
export const installerName = (version: string) => `Trendscope-Setup-${version}.exe`;
const legacyInstallerName = (version: string) => `SocialIntel-Setup-${version}.exe`;

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export interface ReleaseAsset { name: string; browser_download_url: string; size?: number }
export interface Manifest { version: string; file: string; sha512: string; size: number }
interface Found { version: string; installerUrl: string; manifestUrl: string; early: boolean }

/**
 * Picks the installer and manifest out of a GitHub release answer, if it is newer and well-formed. Pre-releases are
 * versions the owner hasn't sent to everyone yet (update rollout): taken only when the rollout allows this person.
 */
export function pickRelease(release: { tag_name?: unknown; draft?: unknown; prerelease?: unknown; assets?: unknown }, current: string,
  opts: { allowPrerelease?: boolean } = {}): Found | null {
  if (release.draft || (release.prerelease && !opts.allowPrerelease) || typeof release.tag_name !== "string") return null;
  const version = release.tag_name.replace(/^v/, "");
  if (!VERSION_RE.test(version) || compareVersions(version, current) <= 0) return null;
  const assets = Array.isArray(release.assets) ? (release.assets as ReleaseAsset[]) : [];
  const url = (name: string) => assets.find((a) => a?.name === name)?.browser_download_url;
  const installerUrl = url(installerName(version)) ?? url(legacyInstallerName(version));
  const manifestUrl = url("latest.json");
  if (!isOfficial(installerUrl) || !isOfficial(manifestUrl)) return null;
  return { version, installerUrl, manifestUrl, early: release.prerelease === true };
}

/** What the update rollout says for the signed-in person (migration 000060): versions they may / may not install. */
export interface RolloutAnswer { allowed: string[]; blocked: string[] }
let rolloutSource: ((current: string) => Promise<RolloutAnswer | null>) | null = null;
/** Set once at start-up (ipc.ts): asks the backend, also reporting this copy's version. */
export function setRolloutSource(fn: (current: string) => Promise<RolloutAnswer | null>): void { rolloutSource = fn; }

/**
 * Versions worth looking up, best first: the download page's latest normal release (unless the rollout holds it back
 * from this person, e.g. paused) and every version the rollout allows them, newer than what they run.
 */
export function updateCandidates(current: string, latestPublic: string | null, rollout: RolloutAnswer | null): string[] {
  const blocked = new Set(rollout?.blocked ?? []);
  const all = new Set<string>();
  if (latestPublic && !blocked.has(latestPublic)) all.add(latestPublic);
  for (const v of rollout?.allowed ?? []) if (typeof v === "string") all.add(v);
  return [...all].filter((v) => VERSION_RE.test(v) && compareVersions(v, current) > 0).sort((a, b) => compareVersions(b, a));
}

export function parseManifest(raw: unknown, version: string): Manifest | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (m["version"] !== version || (m["file"] !== installerName(version) && m["file"] !== legacyInstallerName(version))) return null;
  if (typeof m["sha512"] !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(m["sha512"])) return null;
  if (typeof m["size"] !== "number" || m["size"] < 10_000_000 || m["size"] > 600_000_000) return null;
  return { version, file: installerName(version), sha512: m["sha512"], size: m["size"] };
}

let cache: { at: number; found: Found | null } | null = null;

const ghHeaders = { accept: "application/vnd.github+json", "user-agent": "Trendscope-Desktop" };

/** GitHub release JSON from the download repo (new name first, then the old one); null if neither has it. */
async function fetchRelease(path: string): Promise<Record<string, unknown> | null> {
  for (const repo of [RELEASE_REPO_NEW, RELEASE_REPO]) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/${path}`, { headers: ghHeaders, signal: AbortSignal.timeout(15_000) });
    // 404: that name doesn't exist (yet), no such release, or the page isn't public yet. Not an error for the person.
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
    return (await res.json()) as Record<string, unknown>;
  }
  return null;
}

async function latest(): Promise<Found | null> {
  if (cache && Date.now() - cache.at < 10 * 60_000) return cache.found;
  const current = app.getVersion();
  const pubRaw = await fetchRelease("latest");
  const pub = pubRaw ? pickRelease(pubRaw, current) : null;
  const rollout = rolloutSource ? await rolloutSource(current).catch(() => null) : null;
  let found: Found | null = null;
  for (const version of updateCandidates(current, pub?.version ?? null, rollout).slice(0, 3)) {
    if (pub?.version === version) { found = pub; break; }
    const raw = await fetchRelease(`tags/v${version}`).catch(() => null);
    found = raw ? pickRelease(raw, current, { allowPrerelease: true }) : null;
    if (found) break;
  }
  cache = { at: Date.now(), found };
  return found;
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  const current = app.getVersion();
  if (!app.isPackaged) return { current, available: false, version: null, reason: "Development build" };
  try {
    const found = await latest();
    return { current, available: !!found, version: found?.version ?? null, reason: null, early: found?.early ?? false };
  } catch {
    return { current, available: false, version: null, reason: "Couldn't check for updates (offline?)" };
  }
}

/**
 * `--updated` tells the installer this is an update: it skips the folder page, installs over the current copy and
 * keeps the desktop and Start menu shortcuts instead of deleting and re-adding them.
 */
export const INSTALLER_ARGS = ["--updated"] as const;

async function startInstaller(path: string): Promise<void> {
  const spawned = await new Promise<boolean>((resolve) => {
    const child = spawn(path, [...INSTALLER_ARGS], { detached: true, stdio: "ignore" });
    child.once("error", () => resolve(false));
    child.once("spawn", () => { child.unref(); resolve(true); });
  });
  if (spawned) return;
  // Fallback: open it like a double-click (a normal install; build/installer.nsh still puts the shortcut back).
  const err = await shell.openPath(path);
  if (err) throw new Error(`Could not start the installer: ${err}`);
}

/** Downloads the newer installer, checks it, starts it and quits so it can replace the app. */
export async function installUpdate(): Promise<{ started: boolean }> {
  if (!app.isPackaged) return { started: false };
  cache = null;
  const found = await latest();
  if (!found) return { started: false };
  const mres = await fetch(found.manifestUrl, { signal: AbortSignal.timeout(30_000) });
  const manifest = mres.ok ? parseManifest(await mres.json().catch(() => null), found.version) : null;
  if (!manifest) throw new Error("The update's checksum file is missing or damaged. Try again later.");
  const res = await fetch(found.installerUrl, { signal: AbortSignal.timeout(15 * 60_000) });
  if (!res.ok) throw new Error(`Download failed (HTTP ${res.status}). Try again later.`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length !== manifest.size || createHash("sha512").update(bytes).digest("base64") !== manifest.sha512) {
    throw new Error("The downloaded update didn't pass its safety check, so it wasn't installed. Try again later.");
  }
  const dir = join(app.getPath("temp"), "trendscope-update");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const path = join(dir, manifest.file);
  writeFileSync(path, bytes);
  await startInstaller(path);
  markQuitting();
  setTimeout(() => app.quit(), 500);
  return { started: true };
}
