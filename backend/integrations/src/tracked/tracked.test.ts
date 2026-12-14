// Synthetic Twitch/YouTube responses (TEST DATA ONLY).
import { describe, expect, it } from "vitest";
import { twitchTrackedSnapshot, youtubeTrackedSnapshot } from "./tracked";

describe("tracked accounts", () => {
  it("turns a Twitch channel into live stream, VOD and clip items with clip highlights", () => {
    const snap = twitchTrackedSnapshot({
      user: { id: "TEST-u1", login: "test_streamer", display_name: "Test_Streamer", profile_image_url: "https://img.example.test/a.png" },
      stream: { id: "TEST-s2", title: "Live now", started_at: "2026-01-02T00:00:00Z", viewer_count: 1234 },
      videos: [
        { id: "TEST-v2", stream_id: "TEST-s2", title: "Live now", duration: "1h0m0s", view_count: 10 },
        { id: "TEST-v1", stream_id: "TEST-s1", title: "Yesterday", duration: "3h8m33s", view_count: 5000, created_at: "2026-01-01T00:00:00Z" },
      ],
      clips: [
        { id: "c1", url: "https://clips.example.test/c1", title: "Huge play", view_count: 900, duration: 30, video_id: "TEST-v1", vod_offset: 600 },
        { id: "c2", url: "https://clips.example.test/c2", title: "Same play", view_count: 100, duration: 30, video_id: "TEST-v1", vod_offset: 610 },
        { id: "c3", url: "https://clips.example.test/c3", title: "Live moment", view_count: 50, duration: 20, video_id: "TEST-v2", vod_offset: 120, created_at: "2026-01-02T00:02:20Z" },
      ],
    }, "2026-01-02T01:00:00Z");
    expect(snap.profile).toMatchObject({ externalId: "TEST-u1", handle: "test_streamer", followers: null, profileUrl: "https://www.twitch.tv/test_streamer" });
    expect(snap.batch.items.map((i) => [i.externalId, i.contentType])).toEqual([
      ["TEST-s2", "livestream"], ["TEST-v2", "vod"], ["TEST-v1", "vod"], ["c1", "clip"], ["c2", "clip"], ["c3", "clip"],
    ]);
    expect(snap.batch.items[2]!.durationS).toBe(11313);
    expect(snap.batch.items[0]!.metrics.liveViewers).toBe(1234);
    expect(snap.highlights.get("TEST-v1")!.map((h) => [h.startS, h.views, h.mentions])).toEqual([[600, 1000, 2]]);
    expect(snap.highlights.get("TEST-s2")!.map((h) => [h.startS, h.url])).toEqual([[120, "https://www.twitch.tv/videos/TEST-v2?t=0h2m0s"]]);
    expect(snap.highlights.has("TEST-v2")).toBe(false); // covered by the live stream
  });

  it("turns a YouTube channel into items and keeps subscriber stats for one observation", () => {
    const snap = youtubeTrackedSnapshot({
      channelId: "UCtest", handle: "@TestChannel", title: "Test Channel", thumbnailUrl: null, subscribers: 1000, views: 50000, videoCount: 12,
      videos: [{ id: "TESTvid1", title: "Test", publishedAt: null, thumbnailUrl: null, durationS: 600, contentType: "video", url: "https://www.youtube.com/watch?v=TESTvid1", views: 10, likes: 1, comments: null }],
    }, "2026-01-02T00:00:00Z");
    expect(snap.profile).toMatchObject({ followers: 1000, profileUrl: "https://www.youtube.com/@TestChannel" });
    expect(snap.batch.creators[0]!.followers).toBeNull();
    expect(snap.batch.items[0]!.metrics).toMatchObject({ views: 10, likes: 1, comments: null, shares: null });
  });
});
