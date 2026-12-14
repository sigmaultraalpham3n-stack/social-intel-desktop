// Synthetic Kick responses (TEST DATA ONLY).
import { describe, expect, it, vi } from "vitest";
import { createLogger } from "@sid/shared";
import { KickApi, fetchTrackedKick, kickTrackedSnapshot } from "./kick";
import type { AdapterContext } from "../sdk/adapter";

const ctx = (f: typeof fetch, secrets: Record<string, string> = { KICK_CLIENT_ID: "test-id", KICK_CLIENT_SECRET: "test-secret" }): AdapterContext => ({
  log: createLogger("t", { sink: () => {} }), fetch: f, now: () => new Date("2026-01-02T01:00:00Z"), secret: async (k) => secrets[k] ?? null,
});

describe("Kick tracked channels", () => {
  it("records a live broadcast with viewers, and nothing else, when the channel is live", () => {
    const snap = kickTrackedSnapshot({
      broadcaster_user_id: 42, slug: "test-streamer", stream_title: "TEST late night", category: { name: "Just Chatting" },
      stream: { is_live: true, start_time: "2026-01-02T00:00:00Z", viewer_count: 777, language: "en", thumbnail: "https://img.example.test/t.jpg" },
    }, "2026-01-02T01:00:00Z");
    expect(snap.live).toBe(true);
    expect(snap.profile).toMatchObject({ externalId: "42", handle: "test-streamer", profileUrl: "https://kick.com/test-streamer", followers: null });
    expect(snap.batch.items).toHaveLength(1);
    expect(snap.batch.items[0]).toMatchObject({ externalId: "42:2026-01-02T00:00:00.000Z", contentType: "livestream", categoryHint: "Just Chatting" });
    expect(snap.batch.items[0]!.metrics).toMatchObject({ liveViewers: 777, views: null, likes: null });
    expect(snap.highlights.size).toBe(0);
  });

  it("has no items when the channel is offline", () => {
    const snap = kickTrackedSnapshot({ broadcaster_user_id: 42, slug: "test-streamer", stream: { is_live: false } }, "2026-01-02T01:00:00Z");
    expect(snap.live).toBe(false);
    expect(snap.batch.items).toEqual([]);
  });

  it("gets an app token, then looks the channel up by slug", async () => {
    const f = vi.fn(async (url: string | URL) => String(url).includes("id.kick.com")
      ? new Response(JSON.stringify({ access_token: "test-token", expires_in: 3600 }), { status: 200 })
      : new Response(JSON.stringify({ data: [{ broadcaster_user_id: 42, slug: "test-streamer", stream: { is_live: false } }] }), { status: 200 }));
    const snap = await fetchTrackedKick({ platform: "kick", by: "slug", value: "test-streamer" }, new KickApi(), ctx(f as unknown as typeof fetch));
    expect(snap.profile.externalId).toBe("42");
    expect(String(f.mock.calls[1]![0])).toBe("https://api.kick.com/public/v1/channels?slug=test-streamer");
  });

  it("says so when the channel doesn't exist or Kick isn't set up", async () => {
    const empty = vi.fn(async (url: string | URL) => String(url).includes("id.kick.com")
      ? new Response(JSON.stringify({ access_token: "t", expires_in: 3600 }), { status: 200 })
      : new Response(JSON.stringify({ data: [] }), { status: 200 }));
    await expect(fetchTrackedKick({ platform: "kick", by: "slug", value: "nobody" }, new KickApi(), ctx(empty as unknown as typeof fetch))).rejects.toMatchObject({ kind: "not_available" });
    await expect(fetchTrackedKick({ platform: "kick", by: "slug", value: "nobody" }, new KickApi(), ctx(empty as unknown as typeof fetch, {}))).rejects.toMatchObject({ kind: "auth" });
  });
});
