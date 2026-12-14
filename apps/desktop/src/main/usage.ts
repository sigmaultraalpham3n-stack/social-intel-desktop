import { app, type BrowserWindow } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cpus } from "node:os";
import type { UsageDay, UsageInfo } from "@sid/validation";

/**
 * Local app-usage counter for the Settings graph. Nothing leaves the PC.
 * Once a minute: +1 "open" minute while the app runs (window or tray), +1 "active" minute while the window is focused.
 * Keeps the last 60 days.
 */
const KEEP_DAYS = 60;
const TICK_MS = 60_000;
const file = () => join(app.getPath("userData"), "usage.json");
const startedAt = Date.now();
let days: UsageDay[] = [];
let timer: NodeJS.Timeout | null = null;

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Adds to today's row (creating it) and trims to the newest KEEP_DAYS rows. Pure, for tests. */
export function bump(list: UsageDay[], date: string, add: Partial<Omit<UsageDay, "date">>): UsageDay[] {
  const out = list.filter((d) => d.date !== date);
  const cur = list.find((d) => d.date === date) ?? { date, openMinutes: 0, activeMinutes: 0, launches: 0 };
  out.push({
    date,
    openMinutes: cur.openMinutes + (add.openMinutes ?? 0),
    activeMinutes: cur.activeMinutes + (add.activeMinutes ?? 0),
    launches: cur.launches + (add.launches ?? 0),
  });
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out.slice(-KEEP_DAYS);
}

function load(): void {
  try {
    if (!existsSync(file())) return;
    const raw = JSON.parse(readFileSync(file(), "utf8")) as { days?: unknown };
    if (!Array.isArray(raw.days)) return;
    days = raw.days.filter((d): d is UsageDay =>
      typeof d === "object" && d !== null && typeof (d as UsageDay).date === "string" &&
      [(d as UsageDay).openMinutes, (d as UsageDay).activeMinutes, (d as UsageDay).launches].every((n) => Number.isFinite(n)));
  } catch {
    days = [];
  }
}

function save(): void {
  try {
    writeFileSync(file(), JSON.stringify({ days }));
  } catch {
    // Usage stats are nice to have; never break the app over them.
  }
}

export function startUsageTracking(getWindow: () => BrowserWindow | null): void {
  load();
  days = bump(days, localDate(), { launches: 1 });
  save();
  timer = setInterval(() => {
    const win = getWindow();
    const active = Boolean(win && win.isVisible() && win.isFocused() && !win.isMinimized());
    days = bump(days, localDate(), { openMinutes: 1, activeMinutes: active ? 1 : 0 });
    save();
  }, TICK_MS);
  app.on("will-quit", () => { if (timer) clearInterval(timer); save(); });
}

export function usageInfo(): UsageInfo {
  let memoryKb = 0;
  let cpu = 0;
  let processes = 0;
  let ok = true;
  try {
    for (const m of app.getAppMetrics()) {
      processes++;
      memoryKb += m.memory.workingSetSize;
      cpu += m.cpu.percentCPUUsage;
    }
  } catch {
    ok = false;
  }
  return {
    days,
    memoryMb: ok && processes ? Math.round(memoryKb / 1024) : null,
    // Electron reports percent of one core; divide by the core count for a Task Manager style number.
    cpuPercent: ok && processes ? Math.round((cpu / Math.max(1, navigatorCores())) * 10) / 10 : null,
    processes,
    uptimeMinutes: Math.floor((Date.now() - startedAt) / 60_000),
  };
}

function navigatorCores(): number {
  try {
    return cpus().length || 1;
  } catch {
    return 1;
  }
}
