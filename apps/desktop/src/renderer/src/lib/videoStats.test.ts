// Synthetic inputs only (TEST DATA).
import { describe, expect, it } from "vitest";
import { retentionPoints } from "@sid/validation";
import { biggestDrop, engagementRate, fmtDuration, fmtWatch, interactions, totals } from "./videoStats";

describe("video stats", () => {
  it("adds likes, comments and shares, keeping all-missing as null", () => {
    expect(interactions({ likes: 10, comments: 2, shares: 3 })).toBe(15);
    expect(interactions({ likes: 10, comments: null, shares: null })).toBe(10);
    expect(interactions({ likes: null, comments: null, shares: null })).toBeNull();
  });
  it("engagement needs views", () => {
    expect(engagementRate({ views: 200, likes: 10, comments: 5, shares: 5 })).toBeCloseTo(0.1);
    expect(engagementRate({ views: 0, likes: 1 })).toBeNull();
    expect(engagementRate({ views: null, likes: 1 })).toBeNull();
  });
  it("formats durations and watch time", () => {
    expect(fmtDuration(65)).toBe("1:05");
    expect(fmtDuration(3725)).toBe("1:02:05");
    expect(fmtDuration(null)).toBeNull();
    expect(fmtWatch(45)).toBe("45 min");
    expect(fmtWatch(6000)).toBe("100 hours");
    expect(fmtWatch(undefined)).toBeNull();
  });
  it("weights average % viewed by views and skips videos without it", () => {
    const t = totals([
      { views: 100, likes: 10, avg_view_pct: 50, watch_minutes: 30 },
      { views: 300, likes: 30, avg_view_pct: 70, watch_minutes: 90 },
      { views: 1000, likes: 0, comments: 0, shares: 0 }, // TikTok: no retention
    ]);
    expect(t.views).toBe(1400);
    expect(t.interactions).toBe(40);
    expect(t.avgViewPct).toBeCloseTo(65);
    expect(t.watchMinutes).toBe(120);
    expect(totals([{ views: 5 }]).avgViewPct).toBeNull();
    expect(totals([]).views).toBeNull();
  });
  it("finds the steepest drop after the first moments", () => {
    expect(biggestDrop([{ at: 0, ratio: 1 }, { at: 0.01, ratio: 0.5 }, { at: 0.5, ratio: 0.45 }, { at: 0.6, ratio: 0.2 }])).toEqual({ at: 0.6, drop: 0.25 });
    expect(biggestDrop([{ at: 0, ratio: 1 }])).toBeNull();
  });
  it("cleans retention curves from the backend", () => {
    expect(retentionPoints(null)).toBeNull();
    expect(retentionPoints([{ at: 0.5, ratio: 0.4 }, { at: 0.1, ratio: 0.9, relative: 0.6 }, { at: 2, ratio: 1 }, { at: "x", ratio: 1 }]))
      .toEqual([{ at: 0.1, ratio: 0.9, relative: 0.6 }, { at: 0.5, ratio: 0.4, relative: null }]);
    expect(retentionPoints([])).toBeNull();
  });
});
