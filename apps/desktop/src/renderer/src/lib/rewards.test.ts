import { describe, expect, it } from "vitest";
import { achievements } from "./lifetime";
import { earnedRewards } from "./rewards";

describe("follower achievements", () => {
  const base = { activeMinutes: 0, daysUsed: 0, longestStreak: 0, launches: 0, saved: null, pagesVisited: 0, feedback: 0 };
  it("start at the first follower and give a different mix of rewards", () => {
    expect(earnedRewards(achievements({ ...base, ytFollowers: 1 }))).toEqual(["banner.yt-first", "tag.youtuber", "frame.play-ring"]);
    expect(earnedRewards(achievements({ ...base, ytFollowers: 120 }))).toEqual(["banner.yt-first", "banner.yt-100", "tag.youtuber", "tag.rising", "border.yt-ten", "border.yt-100", "frame.play-ring"]);
    expect(earnedRewards(achievements({ ...base, ttFollowers: 1 }))).toEqual(["tag.tiktoker", "border.tt-first", "frame.duet"]);
    expect(earnedRewards(achievements({ ...base, ytFollowers: null, ttFollowers: 0 }))).toEqual([]);
  });
  it("every follower milestone has at least one reward", async () => {
    const { BORDERS, SPECIAL_BANNERS, TAGS } = await import("@sid/shared");
    const unlocks = new Set([...SPECIAL_BANNERS.map((b) => b.unlock), ...TAGS.map((t) => t.unlock), ...BORDERS.map((b) => b.unlock)]);
    for (const a of achievements(base).filter((x) => /^(yt|tt)\d/.test(x.id))) expect(unlocks.has(a.id), a.id).toBe(true);
  });
});

describe("reward banners", () => {
  it("are earned by their achievement", () => {
    const base = { activeMinutes: 0, daysUsed: 0, longestStreak: 0, launches: 0, saved: null, pagesVisited: 0, feedback: 0 };
    expect(earnedRewards(achievements(base))).toEqual([]);
    expect(earnedRewards(achievements({ ...base, level: 10, longestStreak: 30 }))).toEqual(["banner.lv10", "banner.streak30", "tag.on-fire", "tag.trendsetter", "tag.oracle", "tag.unstoppable",
      "frame.ember", "frame.starlight", "frame.nebula", "frame.blaze"]);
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
    const { BORDERS } = await import("@sid/shared");
    for (const b of BORDERS.filter((x) => x.source === "reward")) expect(ids.has(b.unlock!), b.id).toBe(true);
    const { FRAMES } = await import("@sid/shared");
    for (const fr of FRAMES.filter((x) => x.source === "reward")) expect(fr.unlock === "all" || ids.has(fr.unlock!), fr.id).toBe(true);
    for (const fr of FRAMES.filter((x) => x.source === "special")) expect(fr.exclusive, fr.id).toBeTruthy();
  });
});
