// Uses the synthetic fixture in __fixtures__ (TEST DATA ONLY).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLogger } from "@sid/shared";
import { YoutubeAdapter, chartPages, extractHashtags, fetchYoutubeChannelStats, knownCountries, metric, parseIsoDuration, videoIds, type YtVideoListResponse } from "./adapter";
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

describe("YoutubeAdapter US / English focus (TEST DATA)", () => {
  const adapter = new YoutubeAdapter();
  const focusJob = { platform: "youtube" as const, kind: "charts", params: { regionCode: "US", focus: "us-en" } };
  const v = (id: string, channelId: string, title: string, lang?: string) => ({
    id, snippet: { channelId, channelTitle: `TEST ${channelId}`, title, ...(lang ? { defaultAudioLanguage: lang } : {}) },
    statistics: { viewCount: "10" }, contentDetails: { duration: "PT10M" },
  });

  it("reads channel countries with one extra call and keeps only US/unknown-country English items", async () => {
    const f = vi.fn(async (url: string | URL) => {
      const u = String(url);
      if (u.includes("/videos?")) {
        return new Response(JSON.stringify({ items: [
          v("TEST1", "UCus", "My English Test Video", "en"),
          v("TEST2", "UCes", "Test", "es"),
          v("TEST3", "UCgb", "Another Test Video", "en-GB"),
          v("TEST4", "UCnone", "Lo mejor de la semana para todos", undefined),
          v("TEST5", "UCnone", "Untagged English Test Video", undefined),
        ] }), { status: 200 });
      }
      return new Response(JSON.stringify({ items: [{ id: "UCus", snippet: { country: "US" } }, { id: "UCgb", snippet: { country: "GB" } }, { id: "UCes", snippet: {} }, { id: "UCnone", snippet: {} }] }), { status: 200 });
    });
    const raw = await adapter.collect(focusJob, ctx(f as unknown as typeof fetch));
    expect(f).toHaveBeenCalledTimes(2);
    expect(String(f.mock.calls[1]![0])).toContain("/channels?part=snippet");
    const batch = adapter.normalize(raw, focusJob, "2026-01-02T00:00:00Z");
    expect(batch.items.map((i) => i.externalId)).toEqual(["TEST1", "TEST5"]);
    expect(batch.filteredOut).toBe(3);
    expect(adapter.estimateCost(focusJob).units).toBe(2);
  });

  it("doesn't filter when focus is off", () => {
    const batch = adapter.normalize({ kind: "charts", data: { items: [v("TEST2", "UCes", "Test", "es")] } }, job, "2026-01-02T00:00:00Z");
    expect(batch.items).toHaveLength(1);
    expect(batch.filteredOut).toBeUndefined();
  });
});

describe("YoutubeAdapter wide scan (TEST DATA)", () => {
  const adapter = new YoutubeAdapter();
  const UC = (n: number) => "UC" + String(n).padStart(22, "0");
  const vid = (id: string, channelId: string, title: string) => ({
    id, snippet: { channelId, title, defaultAudioLanguage: "en", description: "x".repeat(900) }, statistics: { viewCount: "7" }, contentDetails: { duration: "PT9M" },
  });

  it("reads a chart page by page up to the asked number of pages", async () => {
    let call = 0;
    const f = vi.fn(async () => {
      call++;
      return new Response(JSON.stringify({ items: [vid(`TESTpage000${call}`, UC(1), "Test Video")], ...(call < 9 ? { nextPageToken: `p${call}` } : {}) }), { status: 200 });
    });
    const j = { platform: "youtube" as const, kind: "charts", params: { regionCode: "US", pages: 3 } };
    const raw = await adapter.collect(j, ctx(f as unknown as typeof fetch));
    expect(f).toHaveBeenCalledTimes(3);
    expect(new URL(String((f.mock.calls as unknown[][])[2]![0])).searchParams.get("pageToken")).toBe("p2");
    expect(adapter.normalize(raw, j, "t").items).toHaveLength(3);
    expect(adapter.estimateCost(j).units).toBe(3);
    expect(adapter.estimateCost({ ...j, params: { ...j.params, pages: 9, focus: "na-en" } }).units).toBe(8);
    expect(chartPages({ ...j, params: { pages: "x" } })).toBe(1);
  });

  it("looks up videos by id (1 unit per 50), skipping countries it already knows", async () => {
    const f = vi.fn(async (url: string | URL) => {
      const u = new URL(String(url));
      if (u.pathname.endsWith("/videos")) {
        expect(u.searchParams.get("id")).toBe("TESTvideo01,TESTvideo02,TESTvideo03");
        return new Response(JSON.stringify({ items: [vid("TESTvideo01", UC(1), "Known US Test Video"), vid("TESTvideo02", UC(2), "Test Video From Brazil"), vid("TESTvideo03", UC(3), "Looked Up Test Video")] }), { status: 200 });
      }
      expect(u.searchParams.get("id")).toBe(UC(3));
      return new Response(JSON.stringify({ items: [{ id: UC(3), snippet: { country: "CA" } }] }), { status: 200 });
    });
    const j = { platform: "youtube" as const, kind: "videos", params: { ids: ["TESTvideo01", "TESTvideo02", "TESTvideo03", "bad id", "TESTvideo01"], focus: "na-en", knownCountries: [`${UC(1)}=US`, `${UC(2)}=br`, "junk=US"] } };
    expect(videoIds(j)).toHaveLength(3);
    expect(knownCountries(j)).toEqual({ [UC(1)]: "US", [UC(2)]: "BR" });
    const raw = await adapter.collect(j, ctx(f as unknown as typeof fetch));
    expect(f).toHaveBeenCalledTimes(2);
    const batch = adapter.normalize(raw, j, "t");
    expect(batch.endpoint).toBe("videos.list:feeds");
    expect(batch.items.map((i) => [i.externalId, i.region, i.rankPosition])).toEqual([["TESTvideo01", "US", null], ["TESTvideo03", "CA", null]]);
    expect(batch.items[0]!.description).toHaveLength(500);
    expect(batch.filteredOut).toBe(1);
    expect(adapter.estimateCost(j)).toEqual({ provider: "youtube", endpoint: "videos.list:ids", units: 2, usd: 0 });
  });

  it("makes no call for an empty id list", async () => {
    const f = vi.fn();
    const raw = await adapter.collect({ platform: "youtube", kind: "videos", params: { ids: [] } }, ctx(f));
    expect(f).not.toHaveBeenCalled();
    expect(raw).toEqual({ kind: "videos", data: { items: [] } });
  });
});
