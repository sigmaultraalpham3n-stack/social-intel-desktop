import type { UsageDay } from "@sid/validation";

/**
 * Pure helpers for the Lifetime page and the viewer usage panels: merging cloud and local usage, streaks,
 * the level and the achievements. Every number comes from counted usage; nothing is estimated.
 */

/** Same day from two sources (cloud and this PC): counters only grow, so the larger value is the true one. */
export function mergeDays(...lists: UsageDay[][]): UsageDay[] {
  const by = new Map<string, UsageDay>();
  for (const list of lists) {
    for (const d of list) {
      const cur = by.get(d.date);
      by.set(d.date, cur
        ? { date: d.date, openMinutes: Math.max(cur.openMinutes, d.openMinutes), activeMinutes: Math.max(cur.activeMinutes, d.activeMinutes), launches: Math.max(cur.launches, d.launches) }
        : { ...d });
    }
  }
  return [...by.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function mergePages(...maps: Record<string, number>[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of maps) for (const [k, v] of Object.entries(m)) out[k] = Math.max(out[k] ?? 0, v);
  return out;
}

const DAY = 86400_000;
const toUtc = (date: string) => Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Longest run of consecutive days with any in-use time, and the run that reaches today (or yesterday). */
export function streaks(days: UsageDay[], today: string): { longest: number; current: number } {
  const used = days.filter((d) => d.activeMinutes > 0).map((d) => toUtc(d.date)).sort((a, b) => a - b);
  let longest = 0, run = 0, prev = NaN;
  for (const t of used) {
    run = t - prev === DAY ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = t;
  }
  const last = used[used.length - 1];
  const gap = last === undefined ? Infinity : (toUtc(today) - last) / DAY;
  return { longest, current: gap <= 1 ? run : 0 };
}

/** Levels grow with in-use hours: level n starts at 5·(n-1)² hours (L2 at 5 h, L3 at 20 h, L5 at 80 h, L10 at 405 h). */
export const levelStart = (n: number) => 5 * (n - 1) * (n - 1);
export function level(activeMinutes: number): { level: number; title: string; progress: number; nextAtHours: number } {
  const hours = Math.max(0, activeMinutes / 60);
  const n = Math.floor(Math.sqrt(hours / 5)) + 1;
  const lo = levelStart(n), hi = levelStart(n + 1);
  return { level: n, title: TITLES[Math.min(TITLES.length - 1, n - 1)]!, progress: (hours - lo) / (hi - lo), nextAtHours: hi };
}
const TITLES = ["Scout", "Spotter", "Tracker", "Analyst", "Trendsetter", "Strategist", "Insider", "Forecaster", "Visionary", "Oracle"];

export interface Achievement { id: string; label: string; detail: string; done: boolean; progress: number }

export function achievements(s: { activeMinutes: number; daysUsed: number; longestStreak: number; launches: number; saved: number | null; pagesVisited: number; feedback: number | null }): Achievement[] {
  const a = (id: string, label: string, detail: string, have: number, need: number): Achievement =>
    ({ id, label, detail, done: have >= need, progress: Math.min(1, need ? have / need : 1) });
  return [
    a("first", "First look", "Open the app", s.launches, 1),
    a("hour", "Hour one", "1 hour in the app", s.activeMinutes, 60),
    a("ten", "Regular", "10 hours in the app", s.activeMinutes, 600),
    a("hundred", "Power user", "100 hours in the app", s.activeMinutes, 6000),
    a("streak7", "On a roll", "7-day streak", s.longestStreak, 7),
    a("streak30", "Unstoppable", "30-day streak", s.longestStreak, 30),
    a("days30", "Month in", "Use it on 30 days", s.daysUsed, 30),
    a("explorer", "Explorer", "Visit 10 different pages", s.pagesVisited, 10),
    a("collector", "Collector", "Save 10 things", s.saved ?? 0, 10),
    a("curator", "Curator", "Save 100 things", s.saved ?? 0, 100),
    a("voice", "Voice", "Send feedback", s.feedback ?? 0, 1),
  ];
}

/** Columns of 7 days (Sunday first) ending this week, for the year heatmap. Days without data are 0. */
export function heatmap(days: UsageDay[], today: Date, weeks = 53): { date: string; minutes: number; future: boolean }[][] {
  const by = new Map(days.map((d) => [d.date, d.activeMinutes]));
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const start = new Date(end);
  start.setDate(end.getDate() - end.getDay() - (weeks - 1) * 7);
  const cols: { date: string; minutes: number; future: boolean }[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + w * 7 + i);
      const key = ymd(d);
      col.push({ date: key, minutes: by.get(key) ?? 0, future: d > end });
    }
    cols.push(col);
  }
  return cols;
}

/** "3 h 20 min", "45 min", "12 d 4 h". */
export function fmtDuration(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  if (m < 60 * 48) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60);
  return `${d} d${h ? ` ${h} h` : ""}`;
}

/** The weekday with the most in-use minutes in total (null without data). */
export function favoriteWeekday(days: UsageDay[]): number | null {
  const sums = [0, 0, 0, 0, 0, 0, 0];
  for (const d of days) sums[new Date(toUtc(d.date)).getUTCDay()]! += d.activeMinutes;
  const max = Math.max(...sums);
  return max > 0 ? sums.indexOf(max) : null;
}
