import { describe, expect, it } from "vitest";
import { feedPlan } from "./scan-plan";

describe("wide YouTube scan brakes", () => {
  it("scans fully with room to spare", () => {
    expect(feedPlan({ db_mb: 100, youtube_units_24h: 2000, pool_size: 500 })).toMatchObject({ feeds: 400, expand: 10, maxVideos: 1000 });
  });
  it("stops growing the pool near the quota or the pool cap", () => {
    expect(feedPlan({ db_mb: 100, youtube_units_24h: 7500, pool_size: 500 }).expand).toBe(0);
    expect(feedPlan({ db_mb: 100, youtube_units_24h: 0, pool_size: 15000 }).expand).toBe(0);
  });
  it("slows down as the database grows and stops before the 500 MB free limit", () => {
    expect(feedPlan({ db_mb: 400, youtube_units_24h: 0, pool_size: 0 })).toMatchObject({ feeds: 150, expand: 0, maxVideos: 300 });
    expect(feedPlan({ db_mb: 455, youtube_units_24h: 0, pool_size: 0 }).feeds).toBe(0);
  });
  it("stops spending quota at 8,500 units in 24 hours", () => {
    expect(feedPlan({ db_mb: 10, youtube_units_24h: 8500, pool_size: 0 })).toMatchObject({ feeds: 0, reason: "YouTube quota nearly used up" });
  });
});
