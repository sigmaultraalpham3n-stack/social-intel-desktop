// Uses the synthetic fixture in __fixtures__ (TEST DATA ONLY).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLogger } from "@sid/shared";
import { YoutubeAdapter, extractHashtags, fetchYoutubeChannelStats, metric, parseIsoDuration, type YtVideoListResponse } from "./adapter";
import type { AdapterContext } from "../sdk/adapter";

const fixture = JSON.parse(readFileSync(join(__dirname, "__fixtures__/TEST_DATA_videos_mostPopular.json"), "utf8")) as YtVideoListResponse;
const job = { platform: "youtube" as const, kind: "charts", params: { regionCode: "US" } };

const ctx = (fetchImpl: typeof fetch, key: string | null = "test-key"): AdapterContext => ({
  log: createLogger("t", { sink: () => {} }),
  fetch: fetchImpl,
  now: () => new Date("2026-01-02T00:00:00Z"),
  secret: async () => key,
});

describe("youtube helpers", () => {
  it("parses ISO durations", () => {
    expect(parseIsoDuration("PT12M30S")).toBe(750);
    expect(parseIsoDuration("PT1H")).toBe(3600);
    expect(parseIsoDuration("P0D")).toBe(0);
    expect(parseIsoDuration("garbage")).toBeNull();
  });
  it("treats missing or invalid metrics as null, never 0", () => {
    expect(metric(undefined)).toBeNull();
    expect(metric("")).toBeNull();
    expect(metric("-5")).toBeNull();
    expect(metric("42")).toBe(42);
  });
  it("extracts unique lowercase hashtags", () => {
    expect(extractHashtags("Hi #Gaming #gaming", "#Tech_2026 and #x")).toEqual(["gaming", "tech_2026"]);
  });
});

describe("YoutubeAdapter", () => {
  const adapter = new YoutubeAdapter();

  it("normalizes videos, shorts and livestreams without inventing metrics", () => {
    const batch = adapter.normalize({ kind: "charts", data: fixture }, job, "2026-01-02T00:00:00.000Z");
    expect(batch.items.map((i) => [i.externalId, i.contentType])).toEqual([
      ["TESTvid0001", "video"],
      ["TESTvid0002", "short"],
      ["TESTvid0003", "livestream"],
    ]);
    const short = batch.items[1]!;
    expect(short.metrics).toEqual({ views: 500, likes: null, comments: null, shares: null, saves: null, liveViewers: null });
    expect(short.url).toBe("https://www.youtube.com/shorts/TESTvid0002");
    expect(batch.items[2]!.metrics.liveViewers).toBe(321);
    expect(batch.items[0]!.hashtags).toEqual(["gaming", "testtag"]);
    expect(batch.items[0]!.rankPosition).toBe(1);
    expect(batch.creators.map((c) => c.externalId)).toEqual(["UCTESTchannel01", "UCTESTchannel02"]);
    expect(batch.creators[0]!.followers).toBeNull();
  });

  it("calls the mostPopular chart endpoint with the key and region", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ items: [] }), { status: 200 }));
    await adapter.collect({ ...job, params: { regionCode: "GB", videoCategoryId: "20" } }, ctx(f));
    const url = new URL(f.mock.calls[0]![0] as string);
    expect(url.pathname).toBe("/youtube/v3/videos");
    expect(url.searchParams.get("chart")).toBe("mostPopular");
    expect(url.searchParams.get("regionCode")).toBe("GB");
    expect(url.searchParams.get("videoCategoryId")).toBe("20");
    expect(url.searchParams.get("key")).toBe("test-key");
  });

  it("fails clearly without an API key and reports capabilities as unavailable", async () => {
    await expect(adapter.collect(job, ctx(vi.fn(), null))).rejects.toMatchObject({ kind: "auth" });
    const caps = await adapter.capabilities(ctx(vi.fn(), null));
    expect(caps.capabilities["discover.videos"]?.status).toBe("unavailable");
    expect(caps.capabilities["metric.shares"]?.status).toBe("unavailable");
  });

  it("rejects malformed responses instead of storing guesses", () => {
    expect(() => adapter.normalize({ kind: "charts", data: {} as YtVideoListResponse }, job, "t")).toThrow();
  });

  it("is free (0 USD) but still reports quota units", () => {
    expect(adapter.estimateCost(job)).toEqual({ provider: "youtube", endpoint: "videos.list:mostPopular", units: 1, usd: 0 });
  });
});

describe("fetchYoutubeChannelStats (TEST DATA)", () => {
  it("batches 50 ids per call, drops malformed ids, and keeps hidden subscriber counts unavailable", async () => {
    const ids = Array.from({ length: 51 }, (_, n) => `UCTESTchan${String(n).padStart(4, "0")}`);
    const f = vi.fn().mockImplementation(async (u: string) => {
      const got = new URL(u).searchParams.get("id")!.split(",");
      return new Response(JSON.stringify({ items: got.map((id, n) => ({
        id, snippet: { title: `TEST ${id}`, customUrl: "@test", thumbnails: { default: { url: "https://example.test/a.jpg" } } },
        statistics: n === 0 ? { hiddenSubscriberCount: true, subscriberCount: "0", viewCount: "10" } : { subscriberCount: "1200", viewCount: "99", videoCount: "3" },
      })) }), { status: 200 });
    });
    const out = await fetchYoutubeChannelStats([...ids, "bad id!", ids[0]!], ctx(f));
    expect(f).toHaveBeenCalledTimes(2);
    expect(out).toHaveLength(51);
    expect(out[0]).toMatchObject({ subscribers: null, views: 10, avatarUrl: "https://example.test/a.jpg", handle: "@test" });
    expect(out[1]).toMatchObject({ subscribers: 1200, videoCount: 3 });
  });
});
