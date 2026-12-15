import { describe, expect, it } from "vitest";
import { achievements } from "./lifetime";
import { earnedRewards } from "./rewards";

describe("reward banners", () => {
  it("are earned by their achievement", () => {
    const base = { activeMinutes: 0, daysUsed: 0, longestStreak: 0, launches: 0, saved: null, pagesVisited: 0, feedback: 0 };
    expect(earnedRewards(achievements(base))).toEqual([]);
    expect(earnedRewards(achievements({ ...base, level: 10, longestStreak: 30 }))).toEqual(["banner.lv10", "banner.streak30", "tag.on-fire", "tag.trendsetter", "tag.oracle", "tag.unstoppable"]);
    expect(earnedRewards(achievements({ ...base, level: 10, longestStreak: 30 }))).not.toContain("banner.complete");
  });
  it("Completionist needs every achievement", () => {
    const list = achievements({ activeMinutes: 0, daysUsed: 0, longestStreak: 0, launches: 0, saved: null, pagesVisited: 0, feedback: 0 }).map((a) => ({ ...a, done: true }));
    expect(earnedRewards(list)).toContain("banner.complete");
  });
  it("every reward banner points at a real achievement", async () => {
    const { SPECIAL_BANNERS } = await import("@sid/shared");
    const ids = new Set(achievements({ activeMinutes: 0, daysUsed: 0, longestStreak: 0, launches: 0, saved: null, pagesVisited: 0, feedback: 0 }).map((a) => a.id));
    for (const b of SPECIAL_BANNERS.filter((x) => x.source === "reward")) expect(b.unlock === "all" || ids.has(b.unlock!), b.id).toBe(true);
    const { TAGS } = await import("@sid/shared");
    for (const t of TAGS) expect(t.unlock === "all" || ids.has(t.unlock), t.id).toBe(true);
  });
});
