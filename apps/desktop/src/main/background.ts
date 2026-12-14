import { app, BrowserWindow, Menu, Notification, Tray, nativeImage } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Logger } from "@sid/shared";
import { localSettingsSchema, type LocalSettings } from "@sid/validation";
import { currentRole, isSignedIn, monitoring, setMonitoring, takeUndeliveredAlerts } from "./backend";
import iconPath from "../../build/icon.png?asset";
import trayIconPath from "../../build/tray.ico?asset";

/**
 * Background behaviour: tray icon, close-to-tray, start with Windows, and desktop pop-ups for new trend alerts.
 * Alerts are created in the cloud after every hourly trend run; this only checks for new ones and shows them.
 */
const DEFAULTS: LocalSettings = { closeToTray: true, startWithWindows: false, desktopAlerts: true, minImportance: 2 };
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
  setTimeout(() => void pollAlerts(), 15_000);
  timer = setInterval(() => { void pollAlerts(); void rebuildTrayMenu(); }, POLL_MS);
  app.on("will-quit", () => { if (timer) clearInterval(timer); tray?.destroy(); });
}
