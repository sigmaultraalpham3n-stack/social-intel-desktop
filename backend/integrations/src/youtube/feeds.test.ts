// TEST DATA ONLY: synthetic feed and ids.
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import type { AdapterContext } from "../sdk/adapter";
import { FEED_URL, fetchChannelFeed, fetchFeaturedChannels, latestUpload, mapLimited, parseYoutubeFeed, recentVideoIds } from "./feeds";

const UC = (n: number) => "UC" + String(n).padStart(22, "0");
const ctx = (fetchImpl: typeof fetch): AdapterContext => ({
  log: createLogger("t", { sink: () => {} }), fetch: fetchImpl, now: () => new Date("2026-12-15T12:00:00Z"), secret: async () => "test-key",
});
const entry = (id: string, published: string) =>
  `<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>TEST &amp; video</title><published>${published}</published></entry>`;
const feed = (...entries: string[]) => `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015">${entries.join("")}</feed>`;

describe("YouTube channel feeds (TEST DATA)", () => {
  it("reads video ids and publish times, skipping malformed entries", () => {
    const f = parseYoutubeFeed(feed(entry("TESTfeed001", "2026-12-15T10:00:00+00:00"), entry("bad", "2026-12-15T10:00:00+00:00"), entry("TESTfeed002", "nope")), UC(1));
    expect(f.entries).toEqual([{ videoId: "TESTfeed001", publishedAt: "2026-12-15T10:00:00.000Z" }, { videoId: "TESTfeed002", publishedAt: null }]);
    expect(latestUpload(f)).toBe("2026-12-15T10:00:00.000Z");
    expect(latestUpload({ channelId: UC(1), entries: [] })).toBeNull();
  });

  it("keeps only recent uploads, newest first, once each", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    const a = parseYoutubeFeed(feed(entry("TESTfeed001", "2026-12-15T10:00:00Z"), entry("TESTfeed002", "2026-12-10T10:00:00Z")), UC(1));
    const b = parseYoutubeFeed(feed(entry("TESTfeed003", "2026-12-15T11:00:00Z"), entry("TESTfeed001", "2026-12-15T10:00:00Z")), UC(2));
    expect(recentVideoIds([a, null, b], now, 48)).toEqual([{ id: "TESTfeed003", channelId: UC(2) }, { id: "TESTfeed001", channelId: UC(1) }]);
  });

  it("fetches the public feed URL, and treats 404 as a channel that is gone", async () => {
    const f = vi.fn(async (url: string | URL) => (String(url).endsWith(UC(1)) ? new Response(feed(entry("TESTfeed001", "2026-12-15T10:00:00Z")), { status: 200 }) : new Response("", { status: 404 })));
    const c = ctx(f as unknown as typeof fetch);
    expect((await fetchChannelFeed(UC(1), c))?.entries).toHaveLength(1);
    expect(String(f.mock.calls[0]![0])).toBe(FEED_URL + UC(1));
    expect(await fetchChannelFeed(UC(2), c)).toBeNull();
    expect(await fetchChannelFeed("not-a-channel", c)).toBeNull();
    const err = vi.fn(async () => new Response("", { status: 500 }));
    await expect(fetchChannelFeed(UC(3), ctx(err as unknown as typeof fetch))).rejects.toMatchObject({ kind: "upstream" });
  });

  it("runs calls with a concurrency limit and turns failures into null", async () => {
    let active = 0, peak = 0;
    const out = await mapLimited([1, 2, 3, 4, 5, 6], 2, async (n) => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 2));
      active--;
      if (n === 3) throw new Error("x");
      return n * 10;
    });
    expect(out).toEqual([10, 20, null, 40, 50, 60]);
    expect(peak).toBe(2);
  });

  it("reads featured channels from multipleChannels sections only", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ items: [
      { snippet: { type: "multipleChannels" }, contentDetails: { channels: [UC(2), UC(3), "bad", UC(1)] } },
      { snippet: { type: "singlePlaylist" }, contentDetails: { playlists: ["PL1"] } },
    ] }), { status: 200 }));
    expect(await fetchFeaturedChannels(UC(1), ctx(f as unknown as typeof fetch))).toEqual([UC(2), UC(3)]);
    expect(String((f.mock.calls as unknown[][])[0]![0])).toContain("/channelSections?part=snippet,contentDetails");
  });
});
