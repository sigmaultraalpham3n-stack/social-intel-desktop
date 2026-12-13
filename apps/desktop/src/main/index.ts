import { app, BrowserWindow, session, shell, Menu } from "electron";
import { join } from "node:path";
import { createLogger } from "@sid/shared";
import { isSafeExternalUrl } from "@sid/validation";
import { registerIpc } from "./ipc";
import { loadWindowState, trackWindowState } from "./window-state";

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
    title: "Social Intel",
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
  trackWindowState(win);
  win.once("ready-to-show", () => win.show());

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

app.on("second-instance", () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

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
  createMainWindow();
  log.info("app ready", { version: app.getVersion(), dev: isDev });
});

app.on("window-all-closed", () => {
  // Tray / minimize-to-tray behaviour arrives in Step 9; until then closing the window exits.
  app.quit();
});

process.on("uncaughtException", (err) => log.error("uncaught exception", { error: err.stack ?? String(err) }));
process.on("unhandledRejection", (err) => log.error("unhandled rejection", { error: String(err) }));
