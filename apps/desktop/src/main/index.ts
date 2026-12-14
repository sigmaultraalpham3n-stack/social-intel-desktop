import { app, BrowserWindow, session, shell, Menu } from "electron";
import { join } from "node:path";
import { createLogger } from "@sid/shared";
import { isSafeExternalUrl } from "@sid/validation";
import { registerIpc } from "./ipc";
import { loadWindowState, trackWindowState } from "./window-state";
import { attachCloseToTray, getSettings, HIDDEN_ARG, isQuitting, loadSettings, showWindow, startBackground } from "./background";
import { attachWindowMode } from "./window-mode";
import { startUsageTracking } from "./usage";
import iconPath from "../../build/icon.ico?asset";
import { LEGACY_DATA_FOLDER } from "./updater";

const log = createLogger("main");
const isDev = !app.isPackaged && Boolean(process.env["ELECTRON_RENDERER_URL"]);

// Production Content Security Policy. Thumbnails come from https sources; no remote scripts ever.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
  "form-action 'none'",
].join("; ");

// The app was called "Social Intel" before 0.2.1. Keep using its data folder (%APPDATA%\Social Intel) so people stay
// signed in and keep their settings, usage and window size after the rename. Must run before anything reads userData.
app.setPath("userData", join(app.getPath("appData"), LEGACY_DATA_FOLDER));

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function createMainWindow(): BrowserWindow {
  const state = loadWindowState();
  const win = new BrowserWindow({
    ...state.bounds,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: "#0a0a0b",
    title: "Trendscope",
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });
  if (state.maximized) win.maximize();
  attachWindowMode(win);
  if (getSettings().fullscreen) win.setFullScreen(true);
  trackWindowState(win);
  // Started by Windows at sign-in: stay in the tray until opened.
  const startHidden = process.argv.includes(HIDDEN_ARG);
  win.once("ready-to-show", () => { if (!startHidden) win.show(); });
  attachCloseToTray(win);

  // Never navigate the app window away or open new Electron windows; send http(s) links to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    const allowed = isDev ? url.startsWith(process.env["ELECTRON_RENDERER_URL"] ?? "") : url.startsWith("file://");
    if (!allowed) event.preventDefault();
  });

  if (isDev && process.env["ELECTRON_RENDERER_URL"]) {
    void win.loadURL(process.env["ELECTRON_RENDERER_URL"]);
  } else {
    void win.loadFile(join(__dirname, "../renderer/index.html"));
  }
  return win;
}

app.on("web-contents-created", (_e, contents) => {
  contents.on("will-attach-webview", (event) => event.preventDefault());
});

app.on("second-instance", () => showWindow());

void app.whenReady().then(() => {
  app.setAppUserModelId("app.socialintel.desktop");
  Menu.setApplicationMenu(null);
  if (!isDev) {
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
      callback({ responseHeaders: { ...details.responseHeaders, "Content-Security-Policy": [CSP] } });
    });
  }
  session.defaultSession.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === "notifications"));
  registerIpc(log);
  loadSettings(); // before the window is made, so full screen applies from the first frame
  let main: BrowserWindow | null = createMainWindow();
  main.on("closed", () => { main = null; });
  startBackground(log, () => main);
  startUsageTracking(() => main);
  log.info("app ready", { version: app.getVersion(), dev: isDev });
});

app.on("window-all-closed", () => {
  // Only reached when close-to-tray is off or the user chose Quit.
  if (isQuitting() || process.platform !== "darwin") app.quit();
});

process.on("uncaughtException", (err) => log.error("uncaught exception", { error: err.stack ?? String(err) }));
process.on("unhandledRejection", (err) => log.error("unhandled rejection", { error: String(err) }));
