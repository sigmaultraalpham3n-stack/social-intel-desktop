import type { BrowserWindow } from "electron";
import { getSettings, updateSettings } from "./background";

/**
 * True full screen (like F11 in a browser: no title bar, covers the taskbar), not a maximised window.
 * F11 toggles it from anywhere in the app; Esc leaves it. The choice is remembered and reapplied at start.
 */
let win: BrowserWindow | null = null;

export function setFullscreen(on?: boolean): { on: boolean } {
  if (!win || win.isDestroyed()) return { on: false };
  const next = on ?? !win.isFullScreen();
  win.setFullScreen(next);
  if (getSettings().fullscreen !== next) updateSettings({ fullscreen: next });
  return { on: next };
}

export function attachWindowMode(w: BrowserWindow): void {
  win = w;
  w.on("enter-full-screen", () => w.webContents.send("app:fullscreen-changed", "1"));
  w.on("leave-full-screen", () => w.webContents.send("app:fullscreen-changed", "0"));
  w.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || input.isAutoRepeat) return;
    if (input.key === "F11") {
      event.preventDefault();
      setFullscreen();
    } else if (input.key === "Escape" && w.isFullScreen()) {
      // Esc leaves full screen, the way browsers do. The page still gets Esc (to close dialogs) when not full screen.
      event.preventDefault();
      setFullscreen(false);
    }
  });
}
