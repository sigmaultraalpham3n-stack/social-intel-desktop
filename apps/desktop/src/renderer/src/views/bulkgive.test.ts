import { describe, expect, it } from "vitest";
import type { PersonRecord } from "@sid/validation";
import { BULK_ITEMS, bulkEligible, describeBulk } from "./BulkGive";
import { describeLog } from "./RecordsView";
import { parseIpcRequest } from "@sid/validation";

const person = (x: Partial<PersonRecord>): PersonRecord => ({
  userId: "u", email: "m@test.invalid", role: "member", name: null, username: null, usernames: [], handle: null, joinedAt: "", approvedAt: null, addedBy: null,
  lastSignInAt: null, lastUsedAt: null, activeMinutes: 0, daysUsed: 0, requestNote: null, isVip: false, vipPending: false, vipPaidAt: null,
  vipGrantedAt: null, vipGrantedBy: null, vipCancelledAt: null, isBeta: false, strikes: 0, note: null, canManage: true, perksByRole: false,
  locked: false, trackedAccounts: 0, youtube: null, saved: 0, feedback: 0, logCount: 0, ...x,
});

describe("bulk give", () => {
  it("lists every banner, border, tag and non-free theme", () => {
    expect(BULK_ITEMS.filter((i) => i.kind === "banner").length).toBe(71); // 63 + 8 follower-milestone banners
    expect(BULK_ITEMS.some((i) => i.id === "theme.dark" || i.id === "theme.light")).toBe(false);
    expect(BULK_ITEMS.find((i) => i.id === "banner.vip")).toMatchObject({ source: "special" });
    expect(BULK_ITEMS.filter((i) => i.kind === "border").length).toBe(29);
    expect(BULK_ITEMS.filter((i) => i.kind === "tag").length).toBeGreaterThanOrEqual(15);
    // Every item, all at once, passes the IPC check (ids and the size limit).
    expect(() => parseIpcRequest("admin:bulk-give", { userIds: ["00000000-0000-4000-8000-000000000000"], itemIds: BULK_ITEMS.map((i) => i.id) })).not.toThrow();
  });
  it("offers only members the caller may change (owner and co-owners already have everything)", () => {
    expect(bulkEligible(person({}))).toBe(true);
    expect(bulkEligible(person({ role: "owner", perksByRole: true, locked: true, canManage: false }))).toBe(false);
    expect(bulkEligible(person({ role: "co_owner", perksByRole: true }))).toBe(false);
    expect(bulkEligible(person({ role: "pending" }))).toBe(false);
    expect(bulkEligible(person({ canManage: false }))).toBe(false);
  });
  it("describes the result in plain words", () => {
    expect(describeBulk({ people: 23, given: 46, alreadyHad: 4, skipped: [] })).toBe("Gave 46 items to 23 people. 4 items were already theirs.");
    expect(describeBulk({ people: 1, given: 1, alreadyHad: 1, skipped: [{ userId: "o", reason: "owner" }] }))
      .toBe("Gave 1 item to 1 person. 1 item was already theirs. Skipped 1 person (the owner's account is locked, and the owner and co-owners already have everything).");
    expect(describeBulk({ people: 0, given: 0, alreadyHad: 3, skipped: [] })).toBe("Nobody needed anything new. 3 items were already theirs.");
  });
  it("writes bulk log lines", () => {
    const base = { id: 1, at: "2026-12-15T00:00:00Z", actor: "co@test.invalid", targetId: null, target: null };
    expect(describeLog({ ...base, action: "inventory_add_bulk", detail: { count: 2, items: ["Aurora Waves", "Galaxy"], more: 0 } }))
      .toBe("Gave items (in bulk) (2 items, Aurora Waves, Galaxy)");
    expect(describeLog({ ...base, action: "bulk_give", detail: { people: 3, given: 6, items: ["VIP"], more: 1 } }))
      .toBe("Gave items to many people (6 items to 3 people, VIP and 1 more)");
  });
});
