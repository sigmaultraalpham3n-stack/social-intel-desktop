import { describe, expect, it } from "vitest";
import { CHANNEL_FEATURES, DOWNTIME_BY_ID, DOWNTIME_FEATURES, DOWNTIME_ID_RE, PROFILE_ACTION_FEATURES, pauseFor, type DowntimePause } from "./downtime";

const p = (feature: string, note: string | null = null): DowntimePause => ({ feature, note, since: "2026-12-15T22:00:00Z", by: null });

describe("downtime registry", () => {
  it("has unique, valid ids and real parent pages", () => {
    const ids = DOWNTIME_FEATURES.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const f of DOWNTIME_FEATURES) {
      expect(f.id).toMatch(DOWNTIME_ID_RE);
      if (f.page) expect(DOWNTIME_BY_ID.has(f.page)).toBe(true);
    }
  });
  it("maps every blocked IPC action to a known feature", () => {
    for (const id of [...Object.values(CHANNEL_FEATURES), ...Object.values(PROFILE_ACTION_FEATURES)]) expect(DOWNTIME_BY_ID.has(id)).toBe(true);
  });
  it("covers every account-linking flow", () => {
    const linking = DOWNTIME_FEATURES.filter((f) => f.area === "Account linking").map((f) => f.id);
    expect(linking).toEqual(expect.arrayContaining(["link.youtube-channel", "link.youtube-analytics", "link.tiktok", "link.tracked-add", "link.request-access"]));
  });
});

describe("pauseFor", () => {
  it("finds the feature, its page, or the whole app, most specific first", () => {
    const m = new Map([["performance", p("performance", "page")], ["all", p("all", "everything")]]);
    expect(pauseFor(new Map(), "link.youtube-analytics")).toBeNull();
    expect(pauseFor(m, "link.youtube-analytics")?.note).toBe("page");
    expect(pauseFor(new Map([["link.youtube-analytics", p("link.youtube-analytics", "own")], ...m]), "link.youtube-analytics")?.note).toBe("own");
    expect(pauseFor(m, "feedback.send")?.note).toBe("everything");
    expect(pauseFor(new Map([["performance", p("performance")]]), "feedback.send")).toBeNull();
  });
});
