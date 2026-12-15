import { describe, expect, it } from "vitest";
import { rolloutStage, type RolloutRelease } from "@sid/validation";
import { describeRollout, fromLocalInput, toLocalInput } from "./UpdatesView";

const NOW = Date.parse("2026-12-15T12:00:00Z");
const base: RolloutRelease = {
  version: "0.3.0", publishedAt: null, onPage: false, betaAt: null, everyoneAt: null, paused: false, note: null, people: [],
  stage: "held", managed: true, githubPublic: null, githubSyncedAt: null, githubError: null, updatedBy: null, updatedAt: null, running: 0,
};
const rel = (x: Partial<RolloutRelease>): RolloutRelease => { const r = { ...base, ...x }; return { ...r, stage: rolloutStage(r, NOW) }; };

describe("update rollout helpers", () => {
  it("works out the stage", () => {
    expect(rel({}).stage).toBe("held");
    expect(rel({ people: ["a"] }).stage).toBe("people");
    expect(rel({ betaAt: "2026-12-15T11:00:00Z" }).stage).toBe("beta");
    expect(rel({ betaAt: "2026-12-16T11:00:00Z" }).stage).toBe("held");
    expect(rel({ betaAt: "2026-12-15T11:00:00Z", everyoneAt: "2026-12-15T11:30:00Z" }).stage).toBe("everyone");
    expect(rel({ everyoneAt: "2026-12-15T11:30:00Z", paused: true }).stage).toBe("paused");
    expect(rel({ managed: false, onPage: true }).stage).toBe("everyone");
    expect(rel({ managed: false, onPage: false }).stage).toBe("held");
  });
  it("says in plain words who gets it and what's scheduled", () => {
    const r = rel({ betaAt: "2026-12-15T11:00:00Z", everyoneAt: "2026-12-18T15:00:00Z" });
    expect(describeRollout(r, NOW)).toMatch(/^Beta testers, co-owners and you can install it\. Everyone gets it /);
    expect(describeRollout(rel({ paused: true, everyoneAt: "2026-12-18T15:00:00Z" }), NOW)).toMatch(/^Paused/);
    expect(describeRollout(rel({ people: ["a", "b"] }), NOW)).toContain("Only the 2 people you picked");
  });
  it("round-trips the date picker's local time", () => {
    const iso = "2026-12-16T15:30:00.000Z";
    expect(fromLocalInput(toLocalInput(iso))).toBe(iso);
    expect(fromLocalInput("")).toBeNull();
  });
});
