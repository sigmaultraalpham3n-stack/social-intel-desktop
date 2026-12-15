// Synthetic inputs only (TEST DATA).
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import type { AdapterContext } from "../sdk/adapter";
import { fetchChannelAnalytics, fetchRetentionCurve, fetchVideoAnalytics, googleAuthorizeUrl, refreshGoogleTokens } from "./youtube-analytics";

const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ctx = (f: typeof fetch): AdapterContext => ({
  log: createLogger("t", { sink: () => {} }), fetch: f, now: () => new Date("2026-01-10T00:00:00Z"), secret: async () => null,
});

describe("YouTube Analytics", () => {
  it("asks only for read-only scopes and offline access", () => {
    const u = new URL(googleAuthorizeUrl("cid", "https://example.test/cb", "st"));
    expect(u.searchParams.get("scope")).toBe("https://www.googleapis.com/auth/youtube.readonly https://www.googleapis.com/auth/yt-analytics.readonly");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("state")).toBe("st");
  });
  it("maps per-video rows by column name and keeps missing values null", async () => {
    const f = vi.fn().mockResolvedValueOnce(res({
      columnHeaders: [{ name: "video" }, { name: "views" }, { name: "averageViewPercentage" }, { name: "estimatedMinutesWatched" }, { name: "shares" }],
      rows: [["vid00001", 120, 55.5, 30, 4], ["vid00002", 10, null, 1, 0]],
    }));
    const rows = await fetchVideoAnalytics("tok", ["vid00001", "vid00002", "bad id!"], ctx(f));
    expect(rows).toEqual([
      expect.objectContaining({ videoId: "vid00001", views: 120, avgViewPct: 55.5, watchMinutes: 30, shares: 4, likes: null }),
      expect.objectContaining({ videoId: "vid00002", views: 10, avgViewPct: null }),
    ]);
    const u = new URL(f.mock.calls[0]![0] as string);
    expect(u.searchParams.get("filters")).toBe("video==vid00001,vid00002");
    expect(u.searchParams.get("ids")).toBe("channel==MINE");
    expect(u.searchParams.get("endDate")).toBe("2026-01-10");
  });
  it("skips the request when there are no valid ids", async () => {
    const f = vi.fn();
    expect(await fetchVideoAnalytics("tok", ["no spaces allowed"], ctx(f))).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });
  it("reads channel totals and retention curves", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(res({ columnHeaders: [{ name: "views" }, { name: "subscribersGained" }], rows: [[500, 7]] }))
      .mockResolvedValueOnce(res({ columnHeaders: [{ name: "elapsedVideoTimeRatio" }, { name: "audienceWatchRatio" }, { name: "relativeRetentionPerformance" }], rows: [[0.01, 1.1, 0.6], [0.02, 0.8, null]] }));
    const ch = await fetchChannelAnalytics("tok", ctx(f), 28);
    expect(ch).toEqual(expect.objectContaining({ days: 28, views: 500, subscribersGained: 7, likes: null }));
    expect(new URL(f.mock.calls[0]![0] as string).searchParams.get("startDate")).toBe("2025-12-13");
    expect(await fetchRetentionCurve("tok", "vid00001", ctx(f))).toEqual([{ at: 0.01, ratio: 1.1, relative: 0.6 }, { at: 0.02, ratio: 0.8, relative: null }]);
  });
  it("treats a refused refresh as an expired sign-in", async () => {
    const f = vi.fn().mockResolvedValueOnce(res({ error: "invalid_grant" }, 400));
    await expect(refreshGoogleTokens("c", "s", { accessToken: "a", refreshToken: "r", scope: "", accessExpiresAt: "2026-01-01T00:00:00Z" }, ctx(f)))
      .rejects.toMatchObject({ kind: "auth" });
  });
});
