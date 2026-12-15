import { app, type BrowserWindow } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { cpus } from "node:os";
import type { UsageDay, UsageInfo, UsageLifetime } from "@sid/validation";
import { reportUsage } from "./backend";

/**
 * App-usage counter for the Settings graph and the Lifetime page.
 * Once a minute: +1 "open" minute while the app runs (window or tray). The window's focus is sampled every 5 seconds
 * and every 60 focused seconds add +1 "active" minute; the seconds not yet making a full minute are reported as
 * `pendingActiveSeconds` so short-session levels (90 s to level 2) move in real time.
 * Keeps the last 60 days plus running lifetime totals. While signed in, the renderer asks for a sync every few
 * minutes (syncUsage) so the totals reach the cloud: they then count across PCs, last forever, and the owner can see
 * how each viewer uses the app.
 */
const KEEP_DAYS = 60;
const SAMPLE_MS = 5_000;
const SAMPLES_PER_MINUTE = 60_000 / SAMPLE_MS;
const file = () => join(app.getPath("userData"), "usage.json");
const startedAt = Date.now();
let days: UsageDay[] = [];
let lifetime: UsageLifetime | null = null;
let timer: NodeJS.Timeout | null = null;
let activeSeconds = 0;
let samples = 0;

/** Local calendar date as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Lifetime totals: the saved ones, or (first run after updating) the sum of the days kept so far. Pure, for tests. */
export function seedLifetime(saved: unknown, list: UsageDay[], today: string): UsageLifetime {
  const s = saved as Partial<UsageLifetime> | null;
  if (s && typeof s.since === "string" && [s.openMinutes, s.activeMinutes, s.launches].every((n) => Number.isFinite(n))) {
    return { since: s.since, openMinutes: s.openMinutes!, activeMinutes: s.activeMinutes!, launches: s.launches! };
  }
  return {
    since: list[0]?.date ?? today,
    openMinutes: list.reduce((a, d) => a + d.openMinutes, 0),
    activeMinutes: list.reduce((a, d) => a + d.activeMinutes, 0),
    launches: list.reduce((a, d) => a + d.launches, 0),
  };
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

/** One focus sample: carries focused seconds into whole active minutes and counts an open minute every full minute. Pure, for tests. */
export function tick(state: { activeSeconds: number; samples: number }, active: boolean, step: number, perMinute: number):
  { activeSeconds: number; samples: number; add: { openMinutes: number; activeMinutes: number } } {
  let sec = state.activeSeconds + (active ? step : 0);
  let samples = state.samples + 1;
  let activeMinutes = 0, openMinutes = 0;
  while (sec >= 60) { sec -= 60; activeMinutes++; }
  if (samples >= perMinute) { samples = 0; openMinutes = 1; }
  return { activeSeconds: sec, samples, add: { openMinutes, activeMinutes } };
}

function load(): void {
  try {
    if (!existsSync(file())) return;
    const raw = JSON.parse(readFileSync(file(), "utf8")) as { days?: unknown; lifetime?: unknown };
    if (!Array.isArray(raw.days)) return;
    days = raw.days.filter((d): d is UsageDay =>
      typeof d === "object" && d !== null && typeof (d as UsageDay).date === "string" &&
      [(d as UsageDay).openMinutes, (d as UsageDay).activeMinutes, (d as UsageDay).launches].every((n) => Number.isFinite(n)));
    lifetime = seedLifetime(raw.lifetime, days, localDate());
  } catch {
    days = [];
  }
}

function life(): UsageLifetime {
  lifetime ??= seedLifetime(null, days, localDate());
  return lifetime;
}

function add(a: Partial<Omit<UsageDay, "date">>): void {
  days = bump(days, localDate(), a);
  const l = life();
  lifetime = { since: l.since, openMinutes: l.openMinutes + (a.openMinutes ?? 0), activeMinutes: l.activeMinutes + (a.activeMinutes ?? 0), launches: l.launches + (a.launches ?? 0) };
}

function save(): void {
  try {
    writeFileSync(file(), JSON.stringify({ days, lifetime: life() }));
  } catch {
    // Usage stats are nice to have; never break the app over them.
  }
}

export function startUsageTracking(getWindow: () => BrowserWindow | null): void {
  load();
  add({ launches: 1 });
  save();
  timer = setInterval(() => {
    const win = getWindow();
    const active = Boolean(win && win.isVisible() && win.isFocused() && !win.isMinimized());
    const t = tick({ activeSeconds, samples }, active, SAMPLE_MS / 1000, SAMPLES_PER_MINUTE);
    activeSeconds = t.activeSeconds;
    samples = t.samples;
    if (t.add.openMinutes || t.add.activeMinutes) {
      add(t.add);
      save();
    }
  }, SAMPLE_MS);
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
    lifetime: life(),
    pendingActiveSeconds: activeSeconds,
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

let lastSync = 0;
/** Sends the kept days and the renderer's time per page to the cloud, at most once a minute. */
export async function syncUsage(pages: Record<string, number>): Promise<boolean> {
  if (Date.now() - lastSync < 60_000) return true;
  lastSync = Date.now();
  try {
    return await reportUsage(days, pages);
  } catch {
    return false;
  }
}
