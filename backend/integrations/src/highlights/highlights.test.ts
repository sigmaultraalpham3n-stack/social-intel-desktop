// Comments and clips below are synthetic (TEST DATA ONLY).
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import { clipHighlights, commentHighlights, fetchTopComments, parseTimestamps, parseTwitchDuration, twitchVodAt, youtubeAt, type ClipLike } from "./highlights";
import type { AdapterContext } from "../sdk/adapter";

describe("timestamps", () => {
  it("parses m:ss and h:mm:ss within the video length", () => {
    expect(parseTimestamps("lol at 4:20 and 1:02:03", 4000)).toEqual([260, 3723]);
    expect(parseTimestamps("12:34", 600)).toEqual([]); // past the end
    expect(parseTimestamps("score 3:75, ratio 16:9, 10.5:30, 1:2:3:4", null)).toEqual([]);
    expect(parseTimestamps("0:05 start", 100)).toEqual([5]);
  });
  it("builds deep links", () => {
    expect(youtubeAt("TESTvid1", 75.9)).toBe("https://www.youtube.com/watch?v=TESTvid1&t=75s");
    expect(twitchVodAt("123", 3725)).toBe("https://www.twitch.tv/videos/123?t=1h2m5s");
    expect(parseTwitchDuration("3h8m33s")).toBe(11313);
    expect(parseTwitchDuration("59s")).toBe(59);
    expect(parseTwitchDuration("junk")).toBeNull();
  });
});

describe("commentHighlights", () => {
  it("groups nearby mentions, weights by likes and ignores chapter lists and lone unliked comments", () => {
    const comments = [
      { text: "2:10 I was not ready", likes: 400 },
      { text: "the part at 2:15 😂", likes: 3 },
      { text: "2:12 again and again", likes: 0 },
      { text: "9:00 is underrated", likes: 1 }, // single, few likes: dropped
      { text: "0:00 intro 1:00 setup 2:00 fight 3:00 end", likes: 900 }, // chapter list: ignored
      { text: "7:45 best moment", likes: 50 },
      { text: "no timestamp here", likes: 1000 },
    ];
    const h = commentHighlights("TESTvid1", comments, 600);
    expect(h.map((x) => [x.rank, x.startS, x.endS, x.mentions])).toEqual([[1, 130, 135, 3], [2, 465, null, 1]]);
    expect(h[0]!.label).toBe("I was not ready");
    expect(h[0]!.url).toBe("https://www.youtube.com/watch?v=TESTvid1&t=130s");
    expect(h[0]!.views).toBeNull();
  });
  it("returns nothing when no comment quotes a time", () => {
    expect(commentHighlights("TESTvid1", [{ text: "great video", likes: 10 }], 600)).toEqual([]);
  });
});

describe("clipHighlights", () => {
  const clip = (id: string, offset: number | null, views: number, extra: Partial<ClipLike> = {}): ClipLike => ({
    id, url: `https://clips.example.test/${id}`, title: `TEST ${id}`, views, durationS: 30, vodOffset: offset, videoId: "999", createdAt: null, ...extra,
  });
  it("groups overlapping clips and ranks moments by total clip views", () => {
    const h = clipHighlights([clip("a", 100, 50), clip("b", 115, 500), clip("c", 2000, 300)]);
    expect(h.map((x) => [x.rank, x.startS, x.views, x.mentions, x.label])).toEqual([[1, 100, 550, 2, "TEST b"], [2, 2000, 300, 1, "TEST c"]]);
    expect(h[0]!.url).toBe("https://www.twitch.tv/videos/999?t=0h1m40s");
    expect(h[0]!.endS).toBe(145);
  });
  it("estimates offsets for live clips without a VOD offset", () => {
    const h = clipHighlights([clip("live", null, 10, { videoId: null, createdAt: "2026-01-02T01:00:30Z" })], { streamStartedAt: "2026-01-02T00:00:00Z" });
    expect(h).toHaveLength(1);
    expect(h[0]!.startS).toBe(3600);
    expect(h[0]!.estimated).toBe(true);
    expect(h[0]!.url).toBe("https://clips.example.test/live");
  });
  it("skips clips it can't place", () => {
    expect(clipHighlights([clip("x", null, 10, { videoId: null })])).toEqual([]);
  });
});

describe("fetchTopComments", () => {
  const ctx = (f: typeof fetch): AdapterContext => ({ log: createLogger("t", { sink: () => {} }), fetch: f, now: () => new Date(), secret: async () => "test-key" });
  it("reads comment text and likes", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ items: [{ snippet: { topLevelComment: { snippet: { textOriginal: "1:00 wow", likeCount: 4 } } } }] }), { status: 200 }));
    expect(await fetchTopComments("TESTvid1", ctx(f as unknown as typeof fetch))).toEqual([{ text: "1:00 wow", likes: 4 }]);
  });
  it("returns null when comments are off, and fails loudly when the quota is used up", async () => {
    const off = vi.fn(async () => new Response(JSON.stringify({ error: { errors: [{ reason: "commentsDisabled" }] } }), { status: 403 }));
    expect(await fetchTopComments("TESTvid1", ctx(off as unknown as typeof fetch))).toBeNull();
    const quota = vi.fn(async () => new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 }));
    await expect(fetchTopComments("TESTvid1", ctx(quota as unknown as typeof fetch))).rejects.toMatchObject({ kind: "rate_limited" });
  });
});
