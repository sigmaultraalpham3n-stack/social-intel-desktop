import { describe, expect, it } from "vitest";
import { achievements, boostTotal, dayFacts, favoriteWeekday, fmtDuration, heatmap, level, levelStart, mergeDays, mergePages, progression, streaks, timeLevel } from "./lifetime";

const day = (date: string, activeMinutes: number, openMinutes = activeMinutes, launches = 1) => ({ date, openMinutes, activeMinutes, launches });

describe("lifetime helpers", () => {
  it("merges cloud and local days by taking the larger counter", () => {
    expect(mergeDays([day("2026-12-02", 10), day("2026-12-01", 5)], [day("2026-12-02", 12, 8, 0)])).toEqual([
      day("2026-12-01", 5), { date: "2026-12-02", openMinutes: 10, activeMinutes: 12, launches: 1 },
    ]);
    expect(mergePages({ overview: 60, saved: 5 }, { overview: 30, recap: 9 })).toEqual({ overview: 60, saved: 5, recap: 9 });
  });
  it("finds the longest and the current streak", () => {
    const days = [day("2026-12-01", 5), day("2026-12-02", 5), day("2026-12-03", 5), day("2026-12-05", 0), day("2026-12-10", 3), day("2026-12-11", 3)];
    expect(streaks(days, "2026-12-12")).toEqual({ longest: 3, current: 2 });
    expect(streaks(days, "2026-12-14")).toEqual({ longest: 3, current: 0 });
    expect(streaks([], "2026-12-14")).toEqual({ longest: 0, current: 0 });
  });
  it("levels up quickly for short sessions", () => {
    expect(level(0)).toMatchObject({ level: 1, title: "Scout", progress: 0, minutesToNext: 1.5 });
    expect(level(1.5).level).toBe(2); // 90 seconds
    expect(levelStart(3)).toBe(3.5); // +2 minutes
    expect(levelStart(4)).toBe(8.5); // +5 minutes
    expect(level(3.5)).toMatchObject({ level: 3, minutesToNext: 5 });
    expect(level(10).level).toBe(4);
    // Gentle: each level a bit longer than the last, never more than 3 hours; level 10 in about 2 hours, 20 in about 11.
    for (let n = 1; n < 200; n++) {
      expect(levelStart(n + 1) - levelStart(n)).toBeLessThanOrEqual(180);
      expect(levelStart(n + 2) - levelStart(n + 1)).toBeGreaterThanOrEqual(levelStart(n + 1) - levelStart(n));
    }
    expect(levelStart(15) - levelStart(14)).toBe(55);
    expect(levelStart(16) - levelStart(15)).toBe(60);
    expect(levelStart(17) - levelStart(16)).toBe(63);
    expect(levelStart(10)).toBeLessThan(120);
    expect(levelStart(20)).toBeLessThan(12 * 60);
    expect(timeLevel(150 * 60)).toBeLessThan(80);
    expect(timeLevel(levelStart(7) + 10)).toBeCloseTo(7 + 10 / 20);
    expect(level(10_000).title).toBe("Trendscope Elite");
  });
  it("adds achievement boosts on top of time", () => {
    expect(level(0, 1.5)).toMatchObject({ level: 2, progress: 0.5, bonus: 1.5 });
    // Boosts add exactly that many levels; the time still needed is counted at your own time pace (half of level 1's 90 s).
    expect(level(0, 1.5).minutesToNext).toBeCloseTo(0.75);
    const base = { activeMinutes: 61, daysUsed: 2, longestStreak: 2, launches: 3, saved: null, pagesVisited: 4, feedback: 0 };
    const list = achievements(base);
    expect(boostTotal(list)).toBe(2); // first, quick, fifteen, hour: half a level each
    const p = progression(base);
    expect(p.level.bonus).toBe(2);
    expect(p.level.level).toBe(Math.floor(timeLevel(61) + 2));
    expect(p.achievements.find((x) => x.id === "level5")!.done).toBe(p.level.level >= 5);
    expect(list.filter((x) => x.id.startsWith("level")).every((x) => x.boost === 0)).toBe(true);
    expect(list.filter((x) => x.tier === "legendary" && !x.id.startsWith("level")).every((x) => x.boost === 1)).toBe(true);
  });
  it("unlocks achievements only from real counts", () => {
    const list = achievements({ activeMinutes: 61, daysUsed: 2, longestStreak: 2, launches: 3, saved: null, pagesVisited: 4, feedback: 0 });
    expect(list.filter((a) => a.done).map((a) => a.id)).toEqual(["first", "quick", "fifteen", "hour"]);
    expect(list.find((a) => a.id === "collector")!.progress).toBe(0);
    expect(list.length).toBeGreaterThanOrEqual(50);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    const more = achievements({
      activeMinutes: 200, daysUsed: 7, longestStreak: 3, launches: 30, saved: 1, pagesVisited: 5, feedback: 1,
      tracked: 1, linked: 2, watchlist: 0, alerts: 12, pages: { emerging: 600, performance: 599 }, bestDayMinutes: 60, weekendDays: 2, level: 3,
    }).filter((a) => a.done).map((a) => a.id);
    expect(more).toEqual(expect.arrayContaining(["streak3", "days7", "focused", "marathon", "opens25", "explorer5", "early", "save1", "track1", "alerts10", "link1", "link2", "voice", "level3"]));
    expect(more).not.toContain("perf"); // 599 s is 9 minutes
    expect(more).not.toContain("weekend");
    expect(more).not.toContain("level5");
  });
  it("counts weekend days, days since the start and the biggest day", () => {
    expect(dayFacts([day("2026-12-12", 5), day("2026-12-13", 0), day("2026-12-14", 90)], "2026-12-20")).toEqual({ weekendDays: 1, daysSinceStart: 8, bestDayMinutes: 90 });
    expect(dayFacts([], "2026-12-20")).toEqual({ weekendDays: 0, daysSinceStart: 0, bestDayMinutes: 0 });
  });
  it("lays out a year heatmap ending this week", () => {
    const cols = heatmap([day("2026-12-14", 42)], new Date(2026, 11, 14), 53);
    expect(cols).toHaveLength(53);
    const last = cols[52]!;
    expect(last[0]!.date).toBe("2026-12-13"); // Sunday
    expect(last[1]).toEqual({ date: "2026-12-14", minutes: 42, future: false });
    expect(last[6]!.future).toBe(true);
  });
  it("formats durations and finds the favourite weekday", () => {
    expect(fmtDuration(45)).toBe("45 min");
    expect(fmtDuration(200)).toBe("3 h 20 min");
    expect(fmtDuration(60 * 50)).toBe("2 d 2 h");
    expect(favoriteWeekday([day("2026-12-14", 30), day("2026-12-13", 10)])).toBe(1);
    expect(favoriteWeekday([])).toBeNull();
  });
});
