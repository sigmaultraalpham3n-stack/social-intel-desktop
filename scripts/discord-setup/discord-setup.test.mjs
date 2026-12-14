import { describe, it, expect } from "vitest";
import { POSTS } from "./content.mjs";
import { ROLES, CATEGORIES, P, overwritesFor, normalizeName } from "./layout.mjs";
import { fillRefs, renderMessage, findChannel } from "./setup.mjs";

const channelKeys = CATEGORIES.flatMap((c) => c.channels.map((ch) => ch.key));
const roleKeys = ROLES.map((r) => r.key);
const fakeIds = (keys) => Object.fromEntries(keys.map((k, i) => [k, String(1000000000000000000n + BigInt(i))]));
const cIds = fakeIds(channelKeys);
const rIds = fakeIds(roleKeys);

describe("discord posts", () => {
  const rendered = Object.entries(POSTS).flatMap(([k, ms]) => ms.map((m) => [k, renderMessage(m, cIds, rIds)]));

  it("every post goes to a channel that exists", () => {
    for (const k of Object.keys(POSTS)) expect(channelKeys).toContain(k);
  });

  it("every {#channel} and {@role} reference resolves", () => {
    for (const [, msg] of rendered) {
      const text = JSON.stringify(msg);
      expect(text).not.toMatch(/\{[#@]\w+\}/);
      expect(text).not.toMatch(/[^<]#(?:welcome|rules|download|instructions|help|feedback|showcase|giveaways|announcements|modlog)\b/);
    }
  });

  it("fits Discord's embed limits", () => {
    for (const [k, msg] of rendered) {
      expect(msg.embeds.length, k).toBeLessThanOrEqual(10);
      let total = 0;
      for (const e of msg.embeds) {
        expect((e.title ?? "").length, k).toBeLessThanOrEqual(256);
        expect((e.description ?? "").length, k).toBeLessThanOrEqual(4096);
        expect((e.fields ?? []).length, k).toBeLessThanOrEqual(25);
        for (const f of e.fields ?? []) {
          expect(f.name.length, k).toBeLessThanOrEqual(256);
          expect(f.value.length, k).toBeLessThanOrEqual(1024);
        }
        total += (e.title ?? "").length + (e.description ?? "").length + (e.fields ?? []).reduce((a, f) => a + f.name.length + f.value.length, 0);
      }
      expect(total, k).toBeLessThanOrEqual(6000);
    }
  });

  it("never pings anyone and leaks no personal details", () => {
    for (const [, msg] of rendered) {
      expect(msg.allowed_mentions).toEqual({ parse: [] });
      const text = JSON.stringify(msg).toLowerCase();
      for (const bad of ["@gmail", "icloud", "jjm", "katie", "4fourqx", "@everyone", "@here"]) expect(text).not.toContain(bad);
    }
  });
});

describe("layout", () => {
  it("has the requested channels and roles", () => {
    for (const k of ["rules", "instructions", "help", "giveaways", "download"]) expect(channelKeys).toContain(k);
    expect(ROLES.map((r) => r.name)).toEqual(expect.arrayContaining(["Owner", "Co-owner", "Mod"]));
  });

  it("only Owner and Co-owner are administrators", () => {
    const admins = ROLES.filter((r) => (r.permissions & P.ADMINISTRATOR) !== 0n).map((r) => r.key);
    expect(admins).toEqual(["owner", "coowner"]);
  });

  it("info channels are read-only for members; staff channels are hidden", () => {
    const start = CATEGORIES.find((c) => c.key === "start");
    const rules = overwritesFor(start.channels.find((c) => c.key === "rules"), start, "E", rIds);
    expect(BigInt(rules[0].deny) & P.SEND_MESSAGES).toBe(P.SEND_MESSAGES);
    const staff = CATEGORIES.find((c) => c.key === "staff");
    const modlog = overwritesFor(staff.channels.find((c) => c.key === "modlog"), staff, "E", rIds);
    expect(BigInt(modlog[0].deny) & P.VIEW_CHANNEL).toBe(P.VIEW_CHANNEL);
    expect(modlog.filter((o) => o.id !== "E").map((o) => o.id)).toEqual([rIds.mod]);
  });

  it("matches existing channels by plain name, alias and type", () => {
    expect(normalizeName("👋・welcome")).toBe("welcome");
    const existing = [{ id: "1", type: 0, name: "general" }, { id: "2", type: 2, name: "General" }];
    const community = CATEGORIES.find((c) => c.key === "community");
    expect(findChannel(existing, community.channels.find((c) => c.key === "general"), 0)?.id).toBe("1");
    expect(findChannel(existing, community.channels.find((c) => c.key === "lounge"), 2)?.id).toBe("2");
    expect(findChannel(existing, community.channels.find((c) => c.key === "help"), 0)).toBeUndefined();
  });

  it("fillRefs links channels and roles", () => {
    expect(fillRefs("see {#rules} or ask {@mod}", { rules: "9" }, { mod: "8" })).toBe("see <#9> or ask <@&8>");
  });
});
