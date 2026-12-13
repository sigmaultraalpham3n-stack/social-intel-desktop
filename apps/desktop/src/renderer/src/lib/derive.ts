import type { Row } from "@sid/validation";
import { num } from "./format";

/** The newest scoring time in a result set. Used as "now" so charts are deterministic and never read the clock. */
export function refTime(rows: Row[]): number {
  let t = 0;
  for (const r of rows) {
    const v = typeof r["computed_at"] === "string" ? Date.parse(r["computed_at"]) : NaN;
    if (Number.isFinite(v) && v > t) t = v;
  }
  return t || Date.parse("2026-01-01T00:00:00Z");
}

const DAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Counts items by platform into fixed time bins ending at `ref` (by publish / go-live time). */
export function timeline(rows: Row[], ref: number, bins: number, binHours: number) {
  const binMs = binHours * 3600_000;
  const end = Math.ceil(ref / binMs) * binMs;
  const start = end - bins * binMs;
  const byPlatform = new Map<string, number[]>();
  for (const r of rows) {
    const t = typeof r["published_at"] === "string" ? Date.parse(r["published_at"]) : NaN;
    if (!Number.isFinite(t) || t < start || t >= end) continue;
    const p = String(r["platform_id"]);
    const arr = byPlatform.get(p) ?? Array.from({ length: bins }, () => 0);
    arr[Math.floor((t - start) / binMs)]! += 1;
    byPlatform.set(p, arr);
  }
  const ticks = Array.from({ length: bins }, (_, i) => {
    const d = new Date(start + i * binMs);
    return binHours >= 24 ? `${d.getMonth() + 1}/${d.getDate()}` : `${DAY[d.getDay()]} ${String(d.getHours()).padStart(2, "0")}:00`;
  });
  return { byPlatform, ticks };
}

export function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const a = m.get(k);
    if (a) a.push(r);
    else m.set(k, [r]);
  }
  return m;
}

export const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

export function scores(rows: Row[]): number[] {
  return rows.map((r) => num(r["score"])).filter((v): v is number => v !== null);
}

export const isRising = (r: Row) => r["stage"] === "emerging" || r["stage"] === "early";
