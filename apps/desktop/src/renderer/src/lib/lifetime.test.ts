import { describe, expect, it } from "vitest";
import { achievements, dayFacts, favoriteWeekday, fmtDuration, heatmap, level, mergeDays, mergePages, streaks } from "./lifetime";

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
  it("levels up with hours in use", () => {
    expect(level(0)).toMatchObject({ level: 1, title: "Scout", progress: 0, nextAtHours: 5 });
    expect(level(5 * 60)).toMatchObject({ level: 2, nextAtHours: 20 });
    expect(level(80 * 60).level).toBe(5);
    expect(level(10_000 * 60).title).toBe("Oracle");
  });
  it("unlocks achievements only from real counts", () => {
    const list = achievements({ activeMinutes: 61, daysUsed: 2, longestStreak: 2, launches: 3, saved: null, pagesVisited: 4, feedback: 0 });
    expect(list.filter((a) => a.done).map((a) => a.id)).toEqual(["first", "hour"]);
    expect(list.find((a) => a.id === "collector")!.progress).toBe(0);
    expect(list.length).toBeGreaterThanOrEqual(40);
    expect(new Set(list.map((a) => a.id)).size).toBe(list.length);
    const more = achievements({
      activeMinutes: 200, daysUsed: 7, longestStreak: 3, launches: 30, saved: 1, pagesVisited: 5, feedback: 1,
      tracked: 1, linked: 2, watchlist: 0, alerts: 12, pages: { emerging: 600, performance: 599 }, bestDayMinutes: 180, weekendDays: 2, level: 1,
    }).filter((a) => a.done).map((a) => a.id);
    expect(more).toEqual(expect.arrayContaining(["streak3", "days7", "marathon", "opens25", "explorer5", "early", "save1", "track1", "alerts10", "link1", "link2", "voice"]));
    expect(more).not.toContain("perf"); // 599 s is 9 minutes
    expect(more).not.toContain("weekend");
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
