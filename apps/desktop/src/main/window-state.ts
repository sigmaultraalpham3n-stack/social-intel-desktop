import { app, screen, type BrowserWindow, type Rectangle } from "electron";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";

export interface WindowState {
  bounds: Rectangle;
  maximized: boolean;
}

const DEFAULT: WindowState = { bounds: { x: 0, y: 0, width: 1440, height: 900 }, maximized: false };
const file = () => join(app.getPath("userData"), "window-state.json");

/** Loads the saved window position/size, falling back to defaults if the saved monitor is gone. */
export function loadWindowState(): WindowState {
  try {
    const parsed = JSON.parse(readFileSync(file(), "utf8")) as WindowState;
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      const b = parsed.bounds;
      return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    });
    return visible ? parsed : { ...DEFAULT, maximized: parsed.maximized };
  } catch {
    return DEFAULT;
  }
}

export function trackWindowState(win: BrowserWindow): void {
  let timer: NodeJS.Timeout | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (win.isDestroyed()) return;
      const state: WindowState = { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
      mkdirSync(dirname(file()), { recursive: true });
      writeFileSync(file(), JSON.stringify(state));
    }, 300);
  };
  win.on("resize", save);
  win.on("move", save);
  win.on("maximize", save);
  win.on("unmaximize", save);
  win.on("close", save);
}
