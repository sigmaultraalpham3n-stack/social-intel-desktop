import { app, shell } from "electron";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { UpdateInfo } from "@sid/validation";
import { markQuitting } from "./background";

/**
 * Local updates. The installer is built on this PC (`pnpm.cmd release:win`) into apps/desktop/release/<version>/.
 * The installed app looks in that folder for a newer SocialIntel-Setup-<version>.exe and offers to run it.
 * Nothing is downloaded and no path ever comes from the renderer or the network.
 */
const RELEASE_DIR = import.meta.env.MAIN_VITE_RELEASE_DIR;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/** Highest version folder in `dir` that holds its installer and is newer than `current`. */
export function findNewerInstaller(dir: string, current: string, list: (d: string) => string[] = (d) => readdirSync(d), exists: (p: string) => boolean = existsSync): { version: string; path: string } | null {
  let best: { version: string; path: string } | null = null;
  let names: string[];
  try { names = list(dir); } catch { return null; }
  for (const v of names) {
    if (!VERSION_RE.test(v) || compareVersions(v, current) <= 0) continue;
    const path = join(dir, v, `SocialIntel-Setup-${v}.exe`);
    if (exists(path) && (!best || compareVersions(v, best.version) > 0)) best = { version: v, path };
  }
  return best;
}

export function checkForUpdate(): UpdateInfo {
  const current = app.getVersion();
  if (!app.isPackaged) return { current, available: false, version: null, reason: "Development build" };
  if (!RELEASE_DIR) return { current, available: false, version: null, reason: "Update folder not configured" };
  const found = findNewerInstaller(RELEASE_DIR, current);
  return { current, available: !!found, version: found?.version ?? null, reason: null };
}

/** Starts the newer installer and quits so it can replace the app. */
export async function installUpdate(): Promise<{ started: boolean }> {
  if (!app.isPackaged || !RELEASE_DIR) return { started: false };
  const found = findNewerInstaller(RELEASE_DIR, app.getVersion());
  if (!found) return { started: false };
  const err = await shell.openPath(found.path);
  if (err) throw new Error(`Could not start the installer: ${err}`);
  markQuitting();
  setTimeout(() => app.quit(), 500);
  return { started: true };
}
