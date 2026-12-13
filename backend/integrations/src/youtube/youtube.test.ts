// Uses the synthetic fixture in __fixtures__ (TEST DATA ONLY).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLogger } from "@sid/shared";
import { YoutubeAdapter, extractHashtags, metric, parseIsoDuration, type YtVideoListResponse } from "./adapter";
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
