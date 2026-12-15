import { describe, expect, it, vi } from "vitest";

vi.mock("./backend", () => ({ db: () => { throw new Error("no backend in tests"); }, friendlyRpcError: (w: string, m: string) => `${w}: ${m}` }));
const { blockingPause, featureForRequest, parseDowntime, pausedError } = await import("./downtime");

const status = (features: string[], isAdmin = false) => ({ isAdmin, paused: features.map((feature) => ({ feature, note: "Back tonight", since: "2026-12-15T22:00:00Z", by: null })) });

describe("downtime guard", () => {
  it("knows which feature each action uses", () => {
    expect(featureForRequest("own:connect-youtube", undefined)).toBe("link.youtube-analytics");
    expect(featureForRequest("profile:act", { action: "username", name: "x" })).toBe("profile.username");
    expect(featureForRequest("profile:act", { action: "claim", ids: [] })).toBeNull();
    expect(featureForRequest("data:query", { view: "items" })).toBeNull();
  });
  it("blocks paused actions for members only", () => {
    expect(blockingPause(status(["link.youtube-analytics"]), "own:connect-youtube", undefined)?.feature).toBe("link.youtube-analytics");
    expect(blockingPause(status(["performance"]), "own:link-youtube", { handle: "@x" })?.feature).toBe("performance");
    expect(blockingPause(status(["all"]), "tracked:add", {})?.feature).toBe("all");
    expect(blockingPause(status(["all"], true), "tracked:add", {})).toBeNull();
    expect(blockingPause(status(["link.tiktok"]), "own:connect-youtube", undefined)).toBeNull();
    expect(blockingPause(null, "own:connect-youtube", undefined)).toBeNull();
  });
  it("says it's being fixed, with the note", () => {
    const e = pausedError("link.youtube-analytics", status(["link.youtube-analytics"]).paused[0]!);
    expect(e.message).toBe("YouTube Analytics (Google sign-in) is being fixed right now and is paused for a moment. Please try again later. Note: Back tonight");
  });
  it("reads the database answer defensively", () => {
    expect(parseDowntime(null)).toBeNull();
    expect(parseDowntime({ isAdmin: true, paused: [{ feature: "videos", note: "", since: "x" }, { nope: 1 }] })).toEqual({ isAdmin: true, paused: [{ feature: "videos", note: null, since: "x", by: null }] });
  });
});
