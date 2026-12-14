import { app, BrowserWindow, Menu, Notification, Tray, nativeImage } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Logger } from "@sid/shared";
import { localSettingsSchema, type LocalSettings } from "@sid/validation";
import { currentRole, isSignedIn, monitoring, runQuery, setMonitoring, takeUndeliveredAlerts, trackedLiveNow } from "./backend";
import { localDate } from "./usage";
import iconPath from "../../build/icon.png?asset";
import trayIconPath from "../../build/tray.ico?asset";

/**
 * Background behaviour: tray icon, close-to-tray, start with Windows, and desktop pop-ups for new trend alerts.
 * Alerts are created in the cloud after every hourly trend run; this only checks for new ones and shows them.
 */
const DEFAULTS: LocalSettings = { closeToTray: true, startWithWindows: false, desktopAlerts: true, minImportance: 2, fullscreen: false, dailyDigest: true, digestHour: 9, liveAlerts: true };
const POLL_MS = 5 * 60_000;
export const HIDDEN_ARG = "--hidden";

const file = () => join(app.getPath("userData"), "settings.json");
let settings: LocalSettings = DEFAULTS;
let tray: Tray | null = null;
let quitting = false;
let timer: NodeJS.Timeout | null = null;
let log: Logger;
let getWindow: () => BrowserWindow | null = () => null;

export function loadSettings(): LocalSettings {
  try {
    if (existsSync(file())) settings = localSettingsSchema.parse({ ...DEFAULTS, ...JSON.parse(readFileSync(file(), "utf8")) });
  } catch {
    settings = DEFAULTS;
  }
  return settings;
}

export function getSettings(): LocalSettings {
  return settings;
}

export function updateSettings(patch: { [K in keyof LocalSettings]?: LocalSettings[K] | undefined }): LocalSettings {
  const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
  settings = localSettingsSchema.parse({ ...settings, ...defined });
  writeFileSync(file(), JSON.stringify(settings, null, 2));
  applyLoginItem();
  return settings;
}

function applyLoginItem(): void {
  if (!app.isPackaged) return; // only the installed app registers itself
  app.setLoginItemSettings({ openAtLogin: settings.startWithWindows, args: [HIDDEN_ARG] });
}

export function showWindow(section?: string): void {
  const win = getWindow();
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  if (section) win.webContents.send("app:navigate", section);
}

/** Closing the window hides it to the tray (when enabled); Quit from the tray really exits. */
export function attachCloseToTray(win: BrowserWindow): void {
  win.on("close", (e) => {
    if (!quitting && settings.closeToTray && tray) {
      e.preventDefault();
      win.hide();
    }
  });
}

/** Lets a real quit (e.g. to run the update installer) bypass close-to-tray. */
export function markQuitting(): void {
  quitting = true;
}

export function isQuitting(): boolean {
  return quitting;
}

async function rebuildTrayMenu(): Promise<void> {
  if (!tray) return;
  let paused: boolean | null = null;
  let isOwner = true;
  try {
    if (await isSignedIn()) {
      isOwner = (await currentRole()) === "owner";
      if (isOwner) paused = !(await monitoring()).enabled;
    }
  } catch {
    paused = null;
  }
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Open Social Intel", click: () => showWindow() },
    { label: "Notifications", click: () => showWindow("notifications") },
    { type: "separator" },
    ...(!isOwner ? [] : [{
      label: paused === null ? "Data collection (sign in first)" : paused ? "Resume data collection" : "Pause data collection",
      enabled: paused !== null,
      click: () => {
        void setMonitoring(Boolean(paused)).then(() => rebuildTrayMenu()).catch((err) => log.warn("pause toggle failed", { error: String(err) }));
      },
    }]),
    {
      label: "Desktop pop-ups",
      type: "checkbox",
      checked: settings.desktopAlerts,
      click: (item) => { updateSettings({ desktopAlerts: item.checked }); notifyRenderer(); },
    },
    { type: "separator" },
    { label: "Quit", click: () => { quitting = true; app.quit(); } },
  ]));
}

function notifyRenderer(): void {
  getWindow()?.webContents.send("app:settings-changed");
}

async function pollAlerts(): Promise<void> {
  try {
    if (!(await isSignedIn())) return;
    const rows = await takeUndeliveredAlerts();
    if (rows.length) getWindow()?.webContents.send("app:alerts-changed");
    if (!settings.desktopAlerts || !Notification.isSupported()) return;
    const shown = rows.filter((r) => Number(r["importance"]) >= settings.minImportance).slice(0, 3);
    for (const r of shown) {
      const n = new Notification({ title: String(r["title"]), body: String(r["body"]), icon: iconPath, silent: Number(r["importance"]) < 3 });
      n.on("click", () => showWindow("notifications"));
      n.show();
    }
    const extra = rows.filter((r) => Number(r["importance"]) >= settings.minImportance).length - shown.length;
    if (extra > 0) {
      const n = new Notification({ title: `${extra} more trend alert${extra === 1 ? "" : "s"}`, body: "Open Notifications to see them all.", icon: iconPath, silent: true });
      n.on("click", () => showWindow("notifications"));
      n.show();
    }
  } catch (err) {
    log.warn("alert check failed", { error: String(err) });
  }
}

const digestFile = () => join(app.getPath("userData"), "digest.json");

/**
 * True when the morning digest is due: on or after the chosen hour, within 6 hours of it (no "morning" pop-up at
 * night), and not already shown today. Pure, for tests.
 */
export function digestDue(now: Date, hour: number, lastShown: string | null): boolean {
  const h = now.getHours();
  return h >= hour && h < hour + 6 && lastShown !== localDate(now);
}

const PLATFORM_NAME: Record<string, string> = { youtube: "YouTube", twitch: "Twitch", kick: "Kick", tiktok: "TikTok", x: "X", reddit: "Reddit", instagram: "Instagram", facebook: "Facebook", threads: "Threads", pinterest: "Pinterest" };
const short = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Builds the digest text from trend rows (emerging first). Pure, for tests. */
export function digestBody(rows: Record<string, unknown>[]): string {
  return rows.slice(0, 5).map((r, i) => `${i + 1}. ${short(String(r["title"] ?? "Untitled"), 46)} (${PLATFORM_NAME[String(r["platform_id"])] ?? String(r["platform_id"] ?? "")})`).join("\n");
}

async function maybeDigest(force = false): Promise<boolean> {
  try {
    if (!force && !settings.dailyDigest) return false;
    let last: string | null = null;
    try { last = (JSON.parse(readFileSync(digestFile(), "utf8")) as { last?: string }).last ?? null; } catch { last = null; }
    if (!force && !digestDue(new Date(), settings.digestHour, last)) return false;
    if (!(await isSignedIn()) || !Notification.isSupported()) return false;
    let res = await runQuery({ view: "items", stage: "emerging", limit: 5 });
    if (res.view === "items" && res.rows.length === 0) res = await runQuery({ view: "items", limit: 5 });
    const rows = res.view === "items" ? res.rows : [];
    if (!rows.length) return false;
    const n = new Notification({ title: "Your morning trends: top 5 breakouts", body: digestBody(rows), icon: iconPath });
    n.on("click", () => showWindow("emerging"));
    n.show();
    if (!force) writeFileSync(digestFile(), JSON.stringify({ last: localDate() }));
    return true;
  } catch (err) {
    log.warn("daily digest failed", { error: String(err) });
    return false;
  }
}

/** Tracked accounts seen live on the previous check; null until the first check (which only records, never pops up). */
let liveBefore: Set<string> | null = null;

/** Ids that are live now but weren't last time. Pure, for tests. */
export function newlyLive(before: Set<string> | null, now: string[]): string[] {
  if (before === null) return [];
  return now.filter((id) => !before.has(id));
}

async function checkLive(): Promise<void> {
  try {
    if (!(await isSignedIn())) return;
    const live = await trackedLiveNow();
    const fresh = new Set(newlyLive(liveBefore, live.map((l) => l.id)));
    liveBefore = new Set(live.map((l) => l.id));
    if (!fresh.size || !settings.liveAlerts || !Notification.isSupported()) return;
    for (const l of live.filter((x) => fresh.has(x.id)).slice(0, 3)) {
      const n = new Notification({ title: `${l.name} is live now`, body: `On ${PLATFORM_NAME[l.platform] ?? l.platform}. Click to open Tracked Accounts.`, icon: iconPath });
      n.on("click", () => showWindow("tracked"));
      n.show();
    }
    getWindow()?.webContents.send("app:alerts-changed");
  } catch (err) {
    log.warn("live check failed", { error: String(err) });
  }
}

/** "Show me now" button in Settings. */
export function showDigestNow(): Promise<boolean> {
  return maybeDigest(true);
}

/** Re-checks right away (after sign-in, or when the renderer asks). */
export function checkAlertsNow(): void {
  void pollAlerts();
  void rebuildTrayMenu();
}

export function startBackground(logger: Logger, windowGetter: () => BrowserWindow | null): void {
  log = logger;
  getWindow = windowGetter;
  loadSettings();
  applyLoginItem();

  // tray.ico holds 16-48 px versions drawn for the tray, so Windows picks a sharp one at any display scale.
  tray = new Tray(nativeImage.createFromPath(trayIconPath));
  tray.setToolTip("Social Intel");
  tray.on("click", () => showWindow());
  void rebuildTrayMenu();

  app.on("before-quit", () => { quitting = true; });
  setTimeout(() => { void pollAlerts(); void maybeDigest(); void checkLive(); }, 15_000);
  timer = setInterval(() => { void pollAlerts(); void rebuildTrayMenu(); void maybeDigest(); void checkLive(); }, POLL_MS);
  app.on("will-quit", () => { if (timer) clearInterval(timer); tray?.destroy(); });
}
