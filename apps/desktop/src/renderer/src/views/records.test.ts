import { describe, expect, it } from "vitest";
import { describeLog, tally } from "./RecordsView";

describe("records helpers", () => {
  it("draws strike tallies in groups of five", () => {
    expect(tally(0)).toBe("");
    expect(tally(3)).toBe("|||");
    expect(tally(5)).toBe("卌");
    expect(tally(7)).toBe("卌 ||");
  });
  it("describes log lines in plain words", () => {
    const base = { id: 1, at: "2026-12-15T00:00:00Z", actor: "owner@test.invalid", targetId: null, target: "m@test.invalid" };
    expect(describeLog({ ...base, action: "strike_add", detail: { change: 1, total: 2, reason: "spam" } })).toBe('Added a strike (2 total): "spam"');
    expect(describeLog({ ...base, action: "create", detail: { role: "member", beta: true } })).toBe("Created their login (beta tester)");
    expect(describeLog({ ...base, action: "rename", detail: { from: "old", to: "new", reason: "rude name" } })).toBe('Changed their display name (old → new): "rude name"');
    expect(describeLog({ ...base, action: "something_new", detail: {} })).toBe("something new");
  });
});
