// Uses synthetic fixtures in __fixtures__ (TEST DATA ONLY).
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLogger } from "@sid/shared";
import { TwitchAdapter, type TwStream } from "./adapter";
import type { AdapterContext } from "../sdk/adapter";

const streamsFixture = JSON.parse(readFileSync(join(__dirname, "__fixtures__/TEST_DATA_streams.json"), "utf8")) as { data: TwStream[] };
const jsonRes = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

const ctx = (fetchImpl: typeof fetch, secrets: Record<string, string> = { TWITCH_CLIENT_ID: "test-id", TWITCH_CLIENT_SECRET: "test-secret" }): AdapterContext => ({
  log: createLogger("t", { sink: () => {} }),
  fetch: fetchImpl,
  now: () => new Date("2026-01-02T00:00:00Z"),
  secret: async (name) => secrets[name] ?? null,
});

describe("TwitchAdapter", () => {
  it("normalizes live streams: viewers only, everything else Twitch lacks stays null", () => {
    const batch = new TwitchAdapter().normalize({ kind: "top_streams", streams: streamsFixture.data }, { platform: "twitch", kind: "top_streams", params: {} }, "t");
    expect(batch.items.map((i) => i.externalId)).toEqual(["TEST-stream-1", "TEST-stream-2"]);
    const first = batch.items[0]!;
    expect(first.contentType).toBe("livestream");
    expect(first.metrics).toEqual({ views: null, likes: null, comments: null, shares: null, saves: null, liveViewers: 1234 });
    expect(first.thumbnailUrl).toBe("https://static-cdn.test.invalid/live_user_test-640x360.jpg");
    expect(first.hashtags).toEqual(["english", "testtag"]);
    expect(first.categoryHint).toBe("Test Game");
    expect(batch.items[1]!.metrics.liveViewers).toBeNull();
    expect(batch.creators[0]).toMatchObject({ externalId: "TEST-u1", handle: "test_streamer_one", profileUrl: "https://www.twitch.tv/test_streamer_one" });
    expect(batch.creators[0]!.partial).toBeUndefined();
  });

  it("normalizes clips with per-game rank and marks clip creators as partial", () => {
    const raw = {
      kind: "top_clips" as const,
      games: [{ id: "g1", name: "Test Game" }, { id: "g2", name: "Other Test Game" }],
      clips: [
        { id: "c1", url: "https://clips.test.invalid/c1", broadcaster_id: "b1", broadcaster_name: "B1", game_id: "g1", view_count: 900, duration: 29.6, created_at: "2026-01-01T00:00:00Z" },
        { id: "c2", url: "https://clips.test.invalid/c2", broadcaster_id: "b2", broadcaster_name: "B2", game_id: "g1", view_count: 500 },
        { id: "c3", url: "https://clips.test.invalid/c3", broadcaster_id: "b1", broadcaster_name: "B1", game_id: "g2" },
      ],
    };
    const batch = new TwitchAdapter().normalize(raw, { platform: "twitch", kind: "top_clips", params: {} }, "t");
    expect(batch.items.map((i) => [i.externalId, i.contentType, i.rankPosition, i.categoryHint])).toEqual([
      ["c1", "clip", 1, "Test Game"], ["c2", "clip", 2, "Test Game"], ["c3", "clip", 1, "Other Test Game"],
    ]);
    expect(batch.items[0]!.durationS).toBe(30);
    expect(batch.items[2]!.metrics.views).toBeNull();
    expect(batch.creators.every((c) => c.partial === true && c.handle === null)).toBe(true);
  });

  it("gets an app token once, then pages through streams with Client-Id and Bearer headers", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(jsonRes(200, { access_token: "tok", expires_in: 3600 }))
      .mockResolvedValueOnce(jsonRes(200, { data: [streamsFixture.data[0]], pagination: { cursor: "next" } }))
      .mockResolvedValueOnce(jsonRes(200, { data: [streamsFixture.data[1]], pagination: {} }));
    const raw = await new TwitchAdapter().collect({ platform: "twitch", kind: "top_streams", params: { pages: 3 } }, ctx(f));
    expect(raw.kind === "top_streams" && raw.streams.length).toBe(2);
    expect(f).toHaveBeenCalledTimes(3); // stopped when the cursor ran out
    const [tokenUrl, tokenInit] = f.mock.calls[0]! as [string, RequestInit];
    expect(tokenUrl).toBe("https://id.twitch.tv/oauth2/token");
    expect(String(tokenInit.body)).toContain("grant_type=client_credentials");
    const [url2, init2] = f.mock.calls[2]! as [string, RequestInit];
    expect(new URL(url2).searchParams.get("after")).toBe("next");
    expect(init2.headers).toMatchObject({ "Client-Id": "test-id", Authorization: "Bearer tok" });
  });

  it("fetches top games, then recent clips per game", async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(jsonRes(200, { access_token: "tok", expires_in: 3600 }))
      .mockResolvedValueOnce(jsonRes(200, { data: [{ id: "g1", name: "G1" }, { id: "g2", name: "G2" }] }))
      .mockImplementation(async () => jsonRes(200, { data: [] }));
    await new TwitchAdapter().collect({ platform: "twitch", kind: "top_clips", params: { games: 2, hours: 24 } }, ctx(f));
    const clipUrl = new URL(f.mock.calls[2]![0] as string);
    expect(clipUrl.pathname).toBe("/helix/clips");
    expect(clipUrl.searchParams.get("game_id")).toBe("g1");
    expect(clipUrl.searchParams.get("started_at")).toBe("2026-01-01T00:00:00.000Z");
    expect(f).toHaveBeenCalledTimes(4);
  });

  it("reports missing or rejected credentials as auth errors", async () => {
    await expect(new TwitchAdapter().collect({ platform: "twitch", kind: "top_streams", params: {} }, ctx(vi.fn(), {}))).rejects.toMatchObject({ kind: "auth" });
    const f = vi.fn().mockResolvedValue(jsonRes(400, { message: "invalid client" }));
    await expect(new TwitchAdapter().collect({ platform: "twitch", kind: "top_streams", params: {} }, ctx(f))).rejects.toMatchObject({ kind: "auth" });
    const caps = await new TwitchAdapter().capabilities(ctx(vi.fn(), {}));
    expect(caps.capabilities["discover.livestreams"]?.status).toBe("unavailable");
    expect(caps.capabilities["metric.likes"]?.status).toBe("unavailable");
  });

  it("is free but reports request units", () => {
    expect(new TwitchAdapter().estimateCost({ platform: "twitch", kind: "top_clips", params: { games: 10 } })).toEqual({ provider: "twitch", endpoint: "helix:games/top+clips", units: 11, usd: 0 });
  });
});

describe("TwitchAdapter US / English focus (TEST DATA)", () => {
  const adapter = new TwitchAdapter();
  const s = (id: string, language: string, title: string): TwStream => ({ id, user_id: `u${id}`, user_login: `test${id}`, user_name: `Test${id}`, language, title, viewer_count: 5 });

  it("asks Twitch for English streams and drops non-English titles", async () => {
    const f = vi.fn(async (url: string | URL) =>
      String(url).includes("oauth2/token") ? jsonRes(200, { access_token: "test-token", expires_in: 3600 }) : jsonRes(200, { data: [], pagination: {} }));
    await adapter.collect({ platform: "twitch", kind: "top_streams", params: { pages: 1, focus: "us-en" } }, ctx(f as unknown as typeof fetch));
    expect(String(f.mock.calls[1]![0])).toContain("language=en");

    const job = { platform: "twitch" as const, kind: "top_streams", params: { focus: "us-en" } };
    const batch = adapter.normalize({ kind: "top_streams", streams: [
      s("1", "en", "Ranked grind with viewers"), s("2", "es", "Jugando con todos"), s("3", "en", "Jugando con todos los amigos de la casa"),
    ] }, job, "2026-01-02T00:00:00Z");
    expect(batch.items.map((i) => i.externalId)).toEqual(["1"]);
    expect(batch.filteredOut).toBe(2);
  });

  it("keeps only English clips", () => {
    const job = { platform: "twitch" as const, kind: "top_clips", params: { focus: "us-en" } };
    const clip = (id: string, language: string) => ({ id, url: `https://clips.example.test/${id}`, broadcaster_id: "b1", broadcaster_name: "Test", game_id: "g", language, title: "Test clip", view_count: 1 });
    const batch = adapter.normalize({ kind: "top_clips", games: [{ id: "g", name: "Test Game" }], clips: [clip("a", "en"), clip("b", "de"), clip("c", "en")] }, job, "2026-01-02T00:00:00Z");
    expect(batch.items.map((i) => [i.externalId, i.rankPosition])).toEqual([["a", 1], ["c", 2]]);
  });
});
