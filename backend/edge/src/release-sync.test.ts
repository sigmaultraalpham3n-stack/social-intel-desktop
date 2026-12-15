import { describe, expect, it } from "vitest";
import { planSync, versionOf, type GhRelease } from "./release-sync";

const rel = (id: number, tag: string, prerelease = false, draft = false): GhRelease => ({ id, tag_name: tag, prerelease, draft });

describe("download page sync for update rollouts", () => {
  it("reads version tags", () => {
    expect(versionOf("v0.3.0")).toBe("0.3.0");
    expect(versionOf("0.10.2")).toBe("0.10.2");
    expect(versionOf("v0.3.0-beta")).toBeNull();
  });

  it("leaves releases without a rollout as they are", () => {
    const plan = planSync([rel(1, "v0.2.1"), rel(2, "v0.2.2"), rel(3, "v0.3.0", true)], []);
    expect(plan.changes).toEqual([]);
    expect(plan.latest).toEqual({ id: 2, version: "0.2.2" });
  });

  it("keeps a held or beta-only version as a pre-release", () => {
    const plan = planSync([rel(2, "v0.2.2"), rel(3, "v0.3.0", true)], [{ version: "0.3.0", public: false }]);
    expect(plan.changes).toEqual([]);
    expect(plan.latest?.version).toBe("0.2.2");
    expect(plan.state).toEqual({ "0.3.0": false });
  });

  it("publishes a version that is out for everyone and makes it the latest", () => {
    const plan = planSync([rel(2, "v0.2.2"), rel(3, "v0.3.0", true)], [{ version: "0.3.0", public: true }]);
    expect(plan.changes).toEqual([{ id: 3, version: "0.3.0", prerelease: false }]);
    expect(plan.latest).toEqual({ id: 3, version: "0.3.0" });
    expect(plan.state).toEqual({ "0.3.0": true });
  });

  it("pulls a paused version back and falls back to the previous one", () => {
    const plan = planSync([rel(2, "v0.2.2"), rel(3, "v0.3.0")], [{ version: "0.3.0", public: false }]);
    expect(plan.changes).toEqual([{ id: 3, version: "0.3.0", prerelease: true }]);
    expect(plan.latest?.version).toBe("0.2.2");
  });

  it("ignores drafts and reports a rollout with no release yet as unknown", () => {
    const plan = planSync([rel(2, "v0.2.2"), rel(4, "v0.4.0", false, true)], [{ version: "0.4.0", public: true }]);
    expect(plan.changes).toEqual([]);
    expect(plan.latest?.version).toBe("0.2.2");
    expect(plan.state).toEqual({ "0.4.0": null });
  });
});
