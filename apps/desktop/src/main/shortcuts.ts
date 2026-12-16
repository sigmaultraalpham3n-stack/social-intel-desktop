import { app, shell } from "electron";
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { basename, join } from "node:path";
import type { ShortcutStatus } from "@sid/validation";

/**
 * Desktop and taskbar (2026-12-16). Reads where Trendscope shows up on this PC and puts the desktop icon back on request.
 *
 * Windows 10 and 11 don't let an app pin itself to the taskbar (Microsoft removed that on purpose), so pinning is a
 * guided one-click step in the app; here we only check whether it's done, by looking at the shortcuts Windows keeps
 * for pinned apps. The desktop shortcut is the same "Trendscope.lnk" the installer writes (build/installer.nsh).
 */

const SHORTCUT = "Trendscope.lnk";
const APP_ID = "app.socialintel.desktop";
/** Where the installer remembers "no desktop icon, please" (build/installer.nsh reads it on every install). */
const REG_KEY = "HKCU\\Software\\Trendscope";
const REG_DESKTOP = "DesktopShortcut";

const same = (a: string, b: string) => a.replace(/\//g, "\\").toLowerCase() === b.replace(/\//g, "\\").toLowerCase();

/** Pure, for tests: is this shortcut one of ours? Matched by the exe it opens, or by name when Windows can't say. */
export function isOurShortcut(file: string, target: string | null, exe: string): boolean {
  if (target) return same(target, exe) || /^trendscope\.exe$/i.test(basename(target.replace(/\\/g, "/")));
  return /^trendscope( \(\d+\))?\.lnk$/i.test(basename(file));
}

function target(file: string): string | null {
  try {
    return shell.readShortcutLink(file).target || null;
  } catch {
    return null;
  }
}

async function hasOurs(dir: string, onlyName?: string): Promise<boolean | null> {
  let names: string[];
  try {
    names = await readdir(dir);
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "ENOENT" ? false : null;
  }
  const exe = process.execPath;
  return names
    .filter((n) => n.toLowerCase().endsWith(".lnk") && (!onlyName || n.toLowerCase() === onlyName.toLowerCase()))
    .some((n) => isOurShortcut(n, target(join(dir, n)), exe));
}

const desktopLink = () => join(app.getPath("desktop"), SHORTCUT);
const pinnedDir = () => join(app.getPath("appData"), "Microsoft", "Internet Explorer", "Quick Launch", "User Pinned", "TaskBar");
const startMenuDir = () => join(app.getPath("appData"), "Microsoft", "Windows", "Start Menu", "Programs");

export async function shortcutStatus(): Promise<ShortcutStatus> {
  if (process.platform !== "win32") return { desktop: null, startMenu: null, pinned: null };
  const [desktop, startMenu, pinned] = await Promise.all([
    hasOurs(app.getPath("desktop"), SHORTCUT),
    hasOurs(startMenuDir(), SHORTCUT),
    hasOurs(pinnedDir()),
  ]);
  return { desktop, startMenu, pinned };
}

/** Writes (or repairs) the desktop icon and tells the installer to keep it on future updates. */
export async function addDesktopShortcut(): Promise<ShortcutStatus> {
  if (process.platform !== "win32") throw new Error("Desktop shortcuts are only made on Windows.");
  const file = desktopLink();
  const exists = (await hasOurs(app.getPath("desktop"), SHORTCUT)) === true;
  const ok = shell.writeShortcutLink(file, exists ? "replace" : "create", {
    target: process.execPath,
    icon: process.execPath,
    iconIndex: 0,
    appUserModelId: APP_ID,
    description: "Trendscope: see what's trending",
  });
  if (!ok) throw new Error("Windows didn't let Trendscope put an icon on your desktop. Try again, or right-click Trendscope in the Start menu and choose More > Open file location.");
  // Someone who unticked "desktop icon" in setup changed their mind: forget that so updates keep the icon.
  await new Promise<void>((resolve) => execFile("reg", ["delete", REG_KEY, "/v", REG_DESKTOP, "/f"], { windowsHide: true }, () => resolve()));
  return shortcutStatus();
}
