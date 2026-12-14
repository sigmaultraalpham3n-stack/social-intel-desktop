import { useSyncExternalStore } from "react";

/**
 * Look-and-feel preferences kept in this PC's localStorage: sound volume, animation speed and compact mode.
 * Applied to <html> before first paint (applyStoredPrefs in main.tsx) so there is no flash.
 */
export interface Prefs {
  /** 0-100. 0 = muted. */
  volume: number;
  /** 1 = Smooth (full animations) … 4 = Instant (no animations). */
  speed: 1 | 2 | 3 | 4;
  compact: boolean;
}

const KEY = "ui.prefs";
const DEFAULTS: Prefs = { volume: 40, speed: 2, compact: false };
export const SPEED_LABEL: Record<Prefs["speed"], string> = { 1: "Smooth", 2: "Balanced", 3: "Quick", 4: "Instant" };
export const SPEED_NOTE: Record<Prefs["speed"], string> = {
  1: "Every animation at full length. The flashiest.",
  2: "Shorter animations, still lively. The default.",
  3: "Very short fades only. Pages appear almost at once.",
  4: "No animations at all. Straight to the content.",
};
/** How long CountUp-style JS animations run at each speed, as a share of their full length. */
export const SPEED_SCALE: Record<Prefs["speed"], number> = { 1: 1, 2: 0.45, 3: 0.15, 4: 0 };

function read(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Prefs>;
    const volume = Number.isFinite(raw.volume) ? Math.max(0, Math.min(100, Math.round(raw.volume!))) : DEFAULTS.volume;
    const speed = ([1, 2, 3, 4] as const).find((s) => s === raw.speed) ?? DEFAULTS.speed;
    return { volume, speed, compact: raw.compact === true };
  } catch {
    return DEFAULTS;
  }
}

let current: Prefs = read();
const listeners = new Set<() => void>();

function apply(p: Prefs): void {
  const el = document.documentElement;
  el.dataset["speed"] = String(p.speed);
  el.dataset["compact"] = p.compact ? "1" : "0";
}

export function applyStoredPrefs(): void {
  apply(current);
}

export function getPrefs(): Prefs {
  return current;
}

export function setPrefs(patch: Partial<Prefs>): void {
  current = { ...current, ...patch };
  localStorage.setItem(KEY, JSON.stringify(current));
  apply(current);
  for (const l of listeners) l();
}

export function usePrefs(): Prefs {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => current);
}
