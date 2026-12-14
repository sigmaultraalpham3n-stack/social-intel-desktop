import { describe, expect, it, vi } from "vitest";
vi.mock("../components/charts/Charts", () => ({}));
vi.mock("../components/charts/base", () => ({}));
vi.mock("../components/Export", () => ({}));
vi.mock("./ItemsView", () => ({}));
vi.mock("./common", () => ({}));
vi.mock("../components/ui", () => ({}));
vi.mock("../lib/useData", () => ({}));
const { weekly } = await import("./RecapView");

describe("weekly recap", () => {
  const ref = Date.parse("2026-12-14T12:00:00Z");
  const at = (h: number) => new Date(ref - h * 3600_000).toISOString();
  const rows = [
    { item_id: "a", platform_id: "youtube", first_seen_at: at(2), velocity: 50, score: 90, stage: "emerging" },
    { item_id: "b", platform_id: "twitch", first_seen_at: at(30), velocity: 500, score: 70, stage: "established" },
    { item_id: "c", platform_id: "youtube", first_seen_at: at(24 * 8), velocity: 999, score: 99 },
    { item_id: "d", platform_id: "youtube", first_seen_at: null, velocity: 10, score: 50 },
  ];
  it("keeps only items first seen in the last 7 days", () => {
    const w = weekly(rows, ref);
    expect(w.week.map((r) => r.item_id)).toEqual(["a", "b"]);
    expect(w.rising).toBe(1);
  });
  it("ranks growers by velocity and best by score, and counts per day per platform", () => {
    const w = weekly(rows, ref);
    expect(w.growers.map((r) => r.item_id)).toEqual(["b", "a"]);
    expect(w.best.map((r) => r.item_id)).toEqual(["a", "b"]);
    expect(w.byPlatform.get("youtube")![6]).toBe(1);
    expect(w.byPlatform.get("twitch")![5]).toBe(1);
    expect(w.ticks).toHaveLength(7);
  });
});
