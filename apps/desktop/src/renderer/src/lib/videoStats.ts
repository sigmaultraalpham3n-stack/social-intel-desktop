import type { Row } from "@sid/validation";
import { num } from "./format";

/**
 * Performance-tab math. Everything here is computed from numbers the platforms report; nothing is estimated.
 * A value the platform doesn't give stays null (shown as "Not available").
 */

/** Likes + comments + shares. Null only when none of the three is known; unknown parts count as missing, not 0. */
export function interactions(r: Row): number | null {
  const parts = [num(r["likes"]), num(r["comments"]), num(r["shares"])];
  if (parts.every((p) => p === null)) return null;
  return parts.reduce<number>((s, p) => s + (p ?? 0), 0);
}

/** Interactions per view, 0..1. Null without views or interactions. */
export function engagementRate(r: Row): number | null {
  const i = interactions(r);
  const v = num(r["views"]);
  if (i === null || v === null || v <= 0) return null;
  return i / v;
}

/** Seconds as "m:ss" or "h:mm:ss". */
export function fmtDuration(v: unknown): string | null {
  const s = num(v);
  if (s === null || s < 0) return null;
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/** Minutes as a short "1.2K hours" / "45 min" text. */
export function fmtWatch(v: unknown): string | null {
  const m = num(v);
  if (m === null || m < 0) return null;
  if (m < 120) return `${Math.round(m)} min`;
  const h = m / 60;
  return h >= 1e4 ? `${(h / 1e3).toFixed(0)}K hours` : h >= 1e3 ? `${(h / 1e3).toFixed(1)}K hours` : `${Math.round(h)} hours`;
}

export interface Totals { videos: number; views: number | null; interactions: number | null; engagement: number | null; avgViewPct: number | null; watchMinutes: number | null }

/**
 * Totals across the given videos. Average % viewed is weighted by views and uses only videos that have it
 * (YouTube with Analytics sign-in), so TikTok videos never drag it toward zero.
 */
export function totals(rows: Row[]): Totals {
  let views: number | null = null;
  let inter: number | null = null;
  let viewsWithInter = 0;
  let pctW = 0;
  let pctViews = 0;
  let watch: number | null = null;
  for (const r of rows) {
    const v = num(r["views"]);
    const i = interactions(r);
    if (v !== null) views = (views ?? 0) + v;
    if (i !== null) {
      inter = (inter ?? 0) + i;
      if (v !== null) viewsWithInter += v;
    }
    const p = num(r["avg_view_pct"]);
    if (p !== null && v !== null && v > 0) { pctW += p * v; pctViews += v; }
    const w = num(r["watch_minutes"]);
    if (w !== null) watch = (watch ?? 0) + w;
  }
  return {
    videos: rows.length, views, interactions: inter,
    engagement: inter !== null && viewsWithInter > 0 ? inter / viewsWithInter : null,
    avgViewPct: pctViews > 0 ? pctW / pctViews : null,
    watchMinutes: watch,
  };
}

/** Where viewers drop off most: the biggest fall between two neighbouring points of a retention curve. */
export function biggestDrop(curve: { at: number; ratio: number }[]): { at: number; drop: number } | null {
  let best: { at: number; drop: number } | null = null;
  for (let k = 1; k < curve.length; k++) {
    const d = curve[k - 1]!.ratio - curve[k]!.ratio;
    // The first few percent always fall (people leave right away): ignore the very start.
    if (curve[k]!.at < 0.03) continue;
    if (d > 0 && (!best || d > best.drop)) best = { at: curve[k]!.at, drop: d };
  }
  return best;
}
