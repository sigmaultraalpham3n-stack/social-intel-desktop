// Synthetic inputs only (TEST DATA).
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import type { AdapterContext } from "../sdk/adapter";
import { fetchOwnYoutube, normalizeHandle, toOwnVideo } from "./youtube-own";
import { exchangeTikTokCode, fetchTikTokProfile, fetchTikTokVideos, tiktokAuthorizeUrl } from "./tiktok";

const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const ctx = (f: typeof fetch, key: string | null = "test-key"): AdapterContext => ({
  log: createLogger("t", { sink: () => {} }), fetch: f, now: () => new Date("2026-01-01T00:00:00Z"), secret: async () => key,
});

describe("own YouTube channel", () => {
  it("normalizes handles and rejects junk", () => {
    expect(normalizeHandle("testhandle")).toBe("@testhandle");
    expect(normalizeHandle("@test.handle")).toBe("@test.handle");
    expect(() => normalizeHandle("bad handle!")).toThrow();
  });
  it("keeps hidden subscriber counts as null and classifies shorts", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(res({ items: [{ id: "UC-TEST", snippet: { title: "Test" }, statistics: { viewCount: "1000", subscriberCount: "50", hiddenSubscriberCount: true, videoCount: "2" }, contentDetails: { relatedPlaylists: { uploads: "UU-TEST" } } }] }))
      .mockResolvedValueOnce(res({ items: [{ contentDetails: { videoId: "v1" } }, { contentDetails: { videoId: "v2" } }] }))
      .mockResolvedValueOnce(res({ items: [
        { id: "v1", snippet: { title: "Short" }, statistics: { viewCount: "10" }, contentDetails: { duration: "PT30S" } },
        { id: "v2", snippet: { title: "Long" }, statistics: { viewCount: "20", likeCount: "3" }, contentDetails: { duration: "PT10M" } },
      ] }));
    const ch = await fetchOwnYoutube("@testhandle", ctx(f));
    expect(ch.subscribers).toBeNull();
    expect(ch.views).toBe(1000);
    expect(ch.videos.map((v) => [v.id, v.contentType, v.likes])).toEqual([["v1", "short", null], ["v2", "video", 3]]);
    expect(new URL(f.mock.calls[0]![0] as string).searchParams.get("forHandle")).toBe("@testhandle");
  });
  it("drops malformed videos", () => expect(toOwnVideo({ id: "x" })).toBeNull());
});

describe("TikTok Display API", () => {
  it("builds the authorize URL with read-only scopes", () => {
    const u = new URL(tiktokAuthorizeUrl("ck", "https://example.test/cb", "st"));
    expect(u.searchParams.get("scope")).toBe("user.info.basic,user.info.profile,user.info.stats,video.list");
    expect(u.searchParams.get("state")).toBe("st");
  });
  it("exchanges a code and computes expiry; a missing token is an auth error", async () => {
    const t = await exchangeTikTokCode("ck", "cs", "code", "https://example.test/cb",
      ctx(vi.fn().mockResolvedValue(res({ access_token: "a", refresh_token: "r", open_id: "o", scope: "video.list", expires_in: 3600, refresh_expires_in: 7200 }))));
    expect(t.accessExpiresAt).toBe("2026-01-01T01:00:00.000Z");
    await expect(exchangeTikTokCode("ck", "cs", "bad", "x", ctx(vi.fn().mockResolvedValue(res({ error: "invalid_grant" }))))).rejects.toMatchObject({ kind: "auth" });
  });
  it("reads profile stats and paginates videos, keeping missing counts null", async () => {
    const p = await fetchTikTokProfile("a", ctx(vi.fn().mockResolvedValue(res({ data: { user: { open_id: "o", username: "test", follower_count: 12 } }, error: { code: "ok" } }))));
    expect(p).toMatchObject({ username: "test", followers: 12, likes: null });
    const f = vi.fn()
      .mockResolvedValueOnce(res({ data: { videos: [{ id: "1", title: "A", view_count: 5, create_time: 1767225600 }], cursor: 9, has_more: true }, error: { code: "ok" } }))
      .mockResolvedValueOnce(res({ data: { videos: [{ id: "2", video_description: "B desc" }], has_more: false }, error: { code: "ok" } }));
    const v = await fetchTikTokVideos("a", ctx(f));
    expect(v.map((x) => [x.id, x.title, x.views])).toEqual([["1", "A", 5], ["2", "B desc", null]]);
    expect(v[0]!.createdAt).toBe("2026-01-01T00:00:00.000Z");
    expect(JSON.parse(String((f.mock.calls[1]![1] as RequestInit).body))).toEqual({ max_count: 20, cursor: 9 });
  });
  it("treats token errors as auth failures", async () => {
    await expect(fetchTikTokProfile("a", ctx(vi.fn().mockResolvedValue(res({ error: { code: "access_token_invalid" } })))))
      .rejects.toMatchObject({ kind: "auth" });
  });
});
