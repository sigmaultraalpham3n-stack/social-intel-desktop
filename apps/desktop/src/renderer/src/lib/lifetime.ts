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

/**
 * Levels (2026-12-15 retune for short sessions). Each level takes a little longer than the one before:
 * L1 -> L2 takes 90 seconds, L2 -> L3 2 minutes, L3 -> L4 5 minutes, then 8, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55,
 * 60 minutes, and after that 3 minutes more per level, never more than 3 hours (level 10 after about 2 hours in the app,
 * 20 after about 11, 40 after about 46). Achievements add half or whole levels on top (see `boost`).
 */
const GAPS = [1.5, 2, 5, 8, 12, 15, 20, 25, 30, 35, 40, 45, 50, 55];
const GAP_CAP = 180;
/** Minutes of in-use time it takes to go from level n to n+1. */
export const levelGap = (n: number) => (n >= 1 && n <= GAPS.length ? GAPS[n - 1]! : Math.min(GAP_CAP, 60 + 3 * (n - GAPS.length - 1)));
/** In-use minutes at which level n starts (without achievement boosts). L1 = 0, L2 = 1.5, L3 = 3.5, L4 = 8.5. */
export function levelStart(n: number): number {
  let m = 0;
  for (let i = 1; i < n; i++) m += levelGap(i);
  return m;
}
/** Level as a fractional number from time alone: 1 at the start, 2.5 halfway from level 2 to 3. */
export function timeLevel(activeMinutes: number): number {
  let n = 1, left = Math.max(0, activeMinutes);
  while (left >= levelGap(n)) { left -= levelGap(n); n++; }
  return n + left / levelGap(n);
}
/** In-use minutes needed to reach a fractional time level (inverse of timeLevel). */
function minutesAt(points: number): number {
  const n = Math.floor(points);
  return levelStart(n) + (points - n) * levelGap(n);
}

export interface LevelInfo {
  level: number;
  title: string;
  /** 0..1 towards the next level. */
  progress: number;
  /** In-use minutes still needed to reach the next level. */
  minutesToNext: number;
  /** Levels added by achievements (already included in `level`). */
  bonus: number;
}
/** The level from in-use minutes plus achievement boosts (whole or half levels). */
export function level(activeMinutes: number, bonus = 0): LevelInfo {
  const fromTime = timeLevel(activeMinutes);
  const points = fromTime + Math.max(0, bonus);
  const n = Math.floor(points + 1e-9);
  const progress = Math.min(1, Math.max(0, points - n));
  const minutesToNext = Math.max(0, minutesAt(fromTime + (1 - progress)) - Math.max(0, activeMinutes));
  return { level: n, title: levelTitle(n), progress, minutesToNext, bonus: Math.max(0, bonus) };
}
const TITLES: [number, string][] = [
  [1, "Scout"], [2, "Spotter"], [3, "Tracker"], [4, "Analyst"], [5, "Trendsetter"], [6, "Strategist"], [7, "Insider"],
  [8, "Forecaster"], [9, "Visionary"], [10, "Oracle"], [15, "Tastemaker"], [20, "Legend"], [30, "Mythic"], [40, "Icon"], [50, "Trendscope Elite"],
];
export function levelTitle(n: number): string {
  let t = TITLES[0]![1];
  for (const [at, name] of TITLES) if (n >= at) t = name;
  return t;
}

export type AchievementTier = "common" | "rare" | "epic" | "legendary";
export type AchievementGroup = "Time" | "Streaks" | "Explorer" | "Collector" | "Your channels" | "Community";
export interface Achievement {
  id: string; label: string; detail: string; done: boolean; progress: number; group: AchievementGroup; tier: AchievementTier;
  /** Levels this achievement adds once unlocked: 0.5 for smaller ones, 1 for big milestones, 0 for the level ones. */
  boost: number;
}
/** Smaller achievements give half a level, big milestones (epic and legendary) a whole one. */
export const TIER_BOOST: Record<AchievementTier, number> = { common: 0.5, rare: 0.5, epic: 1, legendary: 1 };

/** Everything the achievements look at. Cloud counts are null when they aren't available (then they count as 0). */
export interface AchievementStats {
  activeMinutes: number;
  daysUsed: number;
  longestStreak: number;
  launches: number;
  saved: number | null;
  pagesVisited: number;
  feedback: number | null;
  alerts?: number | null;
  tracked?: number | null;
  linked?: number | null;
  /** Your own linked channels' follower counts (YouTube subscribers, TikTok followers); null when not linked. */
  ytFollowers?: number | null;
  ttFollowers?: number | null;
  watchlist?: number | null;
  /** Seconds per page id (Lifetime page map). */
  pages?: Record<string, number>;
  /** Most in-use minutes on a single day. */
  bestDayMinutes?: number;
  /** Days used that fell on a Saturday or Sunday. */
  weekendDays?: number;
  /** Days since the first counted day. */
  daysSinceStart?: number;
  /** The level shown, used only by the level achievements (which add no boost, so there is no loop). */
  level?: number;
}

/**
 * The achievement list (2026-12-14: 11 -> 44). Every one is unlocked by real counts from this login's own use;
 * nothing is estimated and nothing is awarded for other people's data. Grouped, with a rarity tier for the badge.
 */
export function achievements(s: AchievementStats): Achievement[] {
  const n = (v: number | null | undefined) => v ?? 0;
  const pageMin = (id: string) => Math.floor(n(s.pages?.[id]) / 60);
  const out: Achievement[] = [];
  const a = (group: AchievementGroup, tier: AchievementTier, id: string, label: string, detail: string, have: number, need: number, boost = TIER_BOOST[tier]) =>
    out.push({ id, label, detail, group, tier, boost, done: have >= need, progress: Math.min(1, need ? Math.max(0, have) / need : 1) });

  // Time in the app (window in use). Retuned 2026-12-15 for short sessions.
  a("Time", "common", "first", "First look", "Open the app", s.launches, 1);
  a("Time", "common", "quick", "Quick look", "5 minutes in the app", s.activeMinutes, 5);
  a("Time", "common", "fifteen", "Getting started", "15 minutes in the app", s.activeMinutes, 15);
  a("Time", "common", "hour", "Hour one", "1 hour in the app", s.activeMinutes, 60);
  a("Time", "rare", "five", "Settling in", "5 hours in the app", s.activeMinutes, 300);
  a("Time", "rare", "ten", "Regular", "10 hours in the app", s.activeMinutes, 600);
  a("Time", "epic", "fifty", "Dedicated", "25 hours in the app", s.activeMinutes, 1500);
  a("Time", "epic", "hundred", "Power user", "50 hours in the app", s.activeMinutes, 3000);
  a("Time", "legendary", "fivehundred", "Lifer", "150 hours in the app", s.activeMinutes, 9000);
  a("Time", "common", "focused", "Focused", "20 minutes in the app in one day", n(s.bestDayMinutes), 20);
  a("Time", "rare", "marathon", "Marathon", "1 hour in the app in one day", n(s.bestDayMinutes), 60);
  a("Time", "common", "opens25", "Habit", "Open the app 25 times", s.launches, 25);
  a("Time", "rare", "opens250", "Muscle memory", "Open the app 250 times", s.launches, 250);
  // Level milestones add no boost themselves (the level already counts every boost).
  a("Time", "common", "level3", "Tracker", "Reach level 3", n(s.level), 3, 0);
  a("Time", "rare", "level5", "Trendsetter", "Reach level 5", n(s.level), 5, 0);
  a("Time", "epic", "level10", "Oracle", "Reach level 10", n(s.level), 10, 0);
  a("Time", "epic", "level20", "Legend", "Reach level 20", n(s.level), 20, 0);
  a("Time", "legendary", "level30", "Mythic", "Reach level 30", n(s.level), 30, 0);
  a("Time", "legendary", "level50", "Trendscope Elite", "Reach level 50", n(s.level), 50, 0);

  // Streaks and showing up
  a("Streaks", "common", "streak3", "Warming up", "3-day streak", s.longestStreak, 3);
  a("Streaks", "rare", "streak7", "On a roll", "7-day streak", s.longestStreak, 7);
  a("Streaks", "epic", "streak30", "Unstoppable", "30-day streak", s.longestStreak, 30);
  a("Streaks", "legendary", "streak100", "Untouchable", "100-day streak", s.longestStreak, 100);
  a("Streaks", "common", "days7", "Week one", "Use it on 7 days", s.daysUsed, 7);
  a("Streaks", "rare", "days30", "Month in", "Use it on 30 days", s.daysUsed, 30);
  a("Streaks", "epic", "days100", "Century", "Use it on 100 days", s.daysUsed, 100);
  a("Streaks", "common", "weekend", "Weekend warrior", "Use it on 5 weekend days", n(s.weekendDays), 5);
  a("Streaks", "epic", "veteran", "Veteran", "Be around for 180 days", n(s.daysSinceStart), 180);

  // Exploring the app
  a("Explorer", "common", "explorer5", "Curious", "Visit 5 different pages", s.pagesVisited, 5);
  a("Explorer", "rare", "explorer", "Explorer", "Visit 10 different pages", s.pagesVisited, 10);
  a("Explorer", "epic", "cartographer", "Cartographer", "Visit 15 different pages", s.pagesVisited, 15);
  a("Explorer", "common", "early", "Early bird", "10 minutes on Emerging", pageMin("emerging"), 10);
  a("Explorer", "common", "researcher", "Researcher", "10 minutes in Search", pageMin("search"), 10);
  a("Explorer", "common", "clipper", "Clip hunter", "10 minutes on Highlights", pageMin("highlights"), 10);
  a("Explorer", "common", "recap", "Weekly reader", "10 minutes on Weekly Recap", pageMin("recap"), 10);
  a("Explorer", "rare", "trendwatch", "Trend watcher", "1 hour on Trending Now", pageMin("trending-now"), 60);
  a("Explorer", "rare", "analyst", "Number cruncher", "30 minutes on Platform Analytics", pageMin("platforms"), 30);

  // Collecting
  a("Collector", "common", "save1", "Bookmarked", "Save your first thing", n(s.saved), 1);
  a("Collector", "common", "collector", "Collector", "Save 10 things", n(s.saved), 10);
  a("Collector", "rare", "curator", "Curator", "Save 100 things", n(s.saved), 100);
  a("Collector", "epic", "archivist", "Archivist", "Save 500 things", n(s.saved), 500);
  a("Collector", "common", "track1", "On the radar", "Track your first account", n(s.tracked), 1);
  a("Collector", "rare", "track10", "Talent scout", "Track 10 accounts", n(s.tracked), 10);
  a("Collector", "common", "watch1", "Keyword spy", "Add a watchlist term", n(s.watchlist), 1);
  a("Collector", "common", "alerts10", "In the loop", "Receive 10 alerts", n(s.alerts), 10);
  a("Collector", "rare", "alerts100", "First to know", "Receive 100 alerts", n(s.alerts), 100);

  // Your own channels
  a("Your channels", "common", "link1", "Connected", "Link one of your accounts in Performance", n(s.linked), 1);
  a("Your channels", "rare", "link2", "Multi-platform", "Link YouTube and TikTok", n(s.linked), 2);
  a("Your channels", "common", "perf", "Self-check", "10 minutes on Performance", pageMin("performance"), 10);
  // Follower milestones on your own linked channels (2026-12-15). Start at one, so the first is reachable.
  for (const [p, label, who, have] of [["yt", "YouTube", "subscriber", s.ytFollowers], ["tt", "TikTok", "follower", s.ttFollowers]] as const) {
    for (const [need, tier, name] of FOLLOWER_STEPS) {
      const id = `${p}${need >= 1000 ? `${need / 1000}k` : need}`;
      a("Your channels", tier, id, `${label}: ${name}`, need === 1 ? `Get your first ${label} ${who}` : `Reach ${need.toLocaleString("en-US")} ${label} ${who}s`, n(have), need);
    }
  }

  // Community
  a("Community", "common", "voice", "Voice", "Send feedback", n(s.feedback), 1);
  a("Community", "rare", "voice5", "Insider", "Send 5 pieces of feedback", n(s.feedback), 5);
  return out;
}

/** Follower milestones for each linked platform: count, tier, title. */
export const FOLLOWER_STEPS: [number, AchievementTier, string][] = [
  [1, "common", "First fan"], [10, "common", "Ten strong"], [50, "common", "Fifty up"], [100, "rare", "Triple digits"],
  [500, "rare", "Crowd"], [1000, "epic", "One thousand"], [10000, "epic", "Ten thousand"], [100000, "legendary", "Hundred thousand"],
];

/** Levels added by every unlocked achievement together. */
export const boostTotal = (list: Achievement[]) => list.reduce((t, x) => t + (x.done ? x.boost : 0), 0);

/**
 * Level and achievements together: boosts come from every achievement except the level ones, then the level
 * achievements are checked against the boosted level.
 */
export function progression(stats: Omit<AchievementStats, "level">): { level: LevelInfo; achievements: Achievement[] } {
  const bonus = boostTotal(achievements({ ...stats, level: 0 }));
  const lv = level(stats.activeMinutes, bonus);
  return { level: lv, achievements: achievements({ ...stats, level: lv.level }) };
}

export const TIER_LABEL: Record<AchievementTier, string> = { common: "Common", rare: "Rare", epic: "Epic", legendary: "Legendary" };

/** Day-of-week counts for "Weekend warrior" and days since the first counted day for "Veteran". */
export function dayFacts(days: UsageDay[], today: string): { weekendDays: number; daysSinceStart: number; bestDayMinutes: number } {
  const used = days.filter((d) => d.activeMinutes > 0);
  const weekendDays = used.filter((d) => [0, 6].includes(new Date(toUtc(d.date)).getUTCDay())).length;
  const first = days[0]?.date;
  const daysSinceStart = first ? Math.max(0, Math.round((toUtc(today) - toUtc(first)) / DAY)) : 0;
  const bestDayMinutes = used.reduce((m, d) => Math.max(m, d.activeMinutes), 0);
  return { weekendDays, daysSinceStart, bestDayMinutes };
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
