import { describe, expect, it } from "vitest";
import { isSafeExternalUrl } from "./url";
import { IPC_CHANNELS, parseIpcRequest } from "./ipc";
import { normalizeDiscordInvite } from "./admin";

describe("isSafeExternalUrl", () => {
  it.each([
    ["https://www.youtube.com/watch?v=abc", true],
    ["http://example.com", true],
    ["javascript:alert(1)", false],
    ["file:///C:/Windows/System32/calc.exe", false],
    ["ms-settings:privacy", false],
    ["https://user:pass@example.com", false], // secretlint-disable-line -- deliberate test input
    ["not a url", false],
    [42, false],
  ])("%s -> %s", (input, expected) => {
    expect(isSafeExternalUrl(input)).toBe(expected);
  });
});

describe("ipc validation", () => {
  it("lists only the allow-listed channels", () => {
    expect(IPC_CHANNELS.sort()).toEqual([
      "alerts:mark-read", "alerts:rules", "alerts:set-rule", "app:get-info", "auth:sign-in", "auth:sign-out", "auth:status",
      "budget:get", "budget:set", "data:query", "digest:now", "discover:reset", "discover:reset-info", "feedback:send", "monitoring:get", "monitoring:set", "own:connect-tiktok", "own:connect-youtube", "saved:list-ids", "saved:set", "schedule:get", "schedule:set",
      "lifetime:get", "settings:get", "settings:set", "shell:open-external", "tracked:add", "tracked:refresh", "tracked:remove", "update:check", "update:install", "usage:get", "usage:sync", "shortcuts:status", "shortcuts:add-desktop",
      "viewer:create", "viewer:details", "viewer:list", "viewer:remove", "viewer:set-password", "viewer:set-role", "window:fullscreen",
      "access:request", "access:list", "access:decide", "own:link-youtube", "own:refresh", "own:disconnect", "profile:get", "profile:act", "community:links", "community:open-discord", "admin:discord-invite", "admin:social-link", "community:open-social",
      "admin:records", "admin:log", "admin:set-flags", "admin:strike", "admin:set-note", "me:status",
      "admin:messages", "admin:send-message", "admin:end-message", "me:messages", "me:dismiss-message",
      "admin:rename", "admin:set-handle", "admin:inventory", "admin:give-item", "admin:take-item", "admin:bulk-give",
      "vip:offer", "vip:checkout", "vip:manage", "admin:vip-links", "admin:vip-payments",
      "rollout:get", "rollout:set", "rollout:person", "rollout:sync",
      "downtime:status", "admin:set-downtime", "admin:downtime-history",
    ].sort());
  });
  it("update rollout takes only real versions, times and people", () => {
    const id = "00000000-0000-4000-8000-000000000003";
    const ok = { version: "0.3.0", betaAt: "2026-12-16T15:00:00.000Z", everyoneAt: null, paused: false };
    expect(parseIpcRequest("rollout:set", ok)).toEqual(ok);
    expect(() => parseIpcRequest("rollout:set", { ...ok, version: "0.3.0-beta" })).toThrow();
    expect(() => parseIpcRequest("rollout:set", { ...ok, betaAt: "tomorrow" })).toThrow();
    expect(() => parseIpcRequest("rollout:set", { ...ok, extra: 1 })).toThrow();
    expect(parseIpcRequest("rollout:person", { version: "0.3.0", userId: id, add: true })).toEqual({ version: "0.3.0", userId: id, add: true });
    expect(() => parseIpcRequest("rollout:person", { version: "0.3.0", userId: "me", add: true })).toThrow();
  });
  it("admin tools take only sane values", () => {
    const id = "00000000-0000-4000-8000-000000000003";
    expect(parseIpcRequest("admin:strike", { userId: id, delta: 1, reason: "spam" })).toEqual({ userId: id, delta: 1, reason: "spam" });
    expect(() => parseIpcRequest("admin:strike", { userId: id, delta: 0 })).toThrow();
    expect(() => parseIpcRequest("admin:strike", { userId: id, delta: 11 })).toThrow();
    expect(() => parseIpcRequest("admin:set-flags", { userId: id })).toThrow();
    expect(parseIpcRequest("admin:set-flags", { userId: id, vip: true })).toEqual({ userId: id, vip: true });
    expect(() => parseIpcRequest("admin:set-note", { userId: "nope", note: "" })).toThrow();
    expect(parseIpcRequest("viewer:create", { email: "a@b.co", password: "x".repeat(10), beta: true, vip: true })).toBeTruthy();
    expect(parseIpcRequest("admin:send-message", { userId: null, title: "Hi", body: "Hello all" })).toEqual({ userId: null, title: "Hi", body: "Hello all" });
    expect(() => parseIpcRequest("admin:send-message", { userId: null, title: "", body: "x" })).toThrow();
    expect(() => parseIpcRequest("admin:send-message", { userId: null, title: "x", body: "y".repeat(1001) })).toThrow();
    expect(parseIpcRequest("admin:rename", { userId: id, name: "trend.fox", message: "Rule 2" })).toBeTruthy();
    expect(() => parseIpcRequest("admin:rename", { userId: id, name: "trend fox!", message: "Rule 2" })).toThrow();
    expect(() => parseIpcRequest("admin:rename", { userId: id, name: "trendfox", message: " " })).toThrow();
    expect(parseIpcRequest("admin:give-item", { userId: id, itemId: "banner.vip" })).toBeTruthy();
    expect(parseIpcRequest("admin:bulk-give", { userIds: [id], itemIds: ["banner.01", "theme.galaxy"] })).toEqual({ userIds: [id], itemIds: ["banner.01", "theme.galaxy"] });
    expect(() => parseIpcRequest("admin:bulk-give", { userIds: [], itemIds: ["banner.01"] })).toThrow();
    expect(() => parseIpcRequest("admin:bulk-give", { userIds: [id], itemIds: [] })).toThrow();
    expect(() => parseIpcRequest("admin:bulk-give", { userIds: ["everyone"], itemIds: ["banner.01"] })).toThrow();
    expect(() => parseIpcRequest("admin:bulk-give", { userIds: Array(501).fill(id), itemIds: ["banner.01"] })).toThrow();
    expect(() => parseIpcRequest("admin:bulk-give", { userIds: [id], itemIds: ["drop table"] })).toThrow();
    expect(() => parseIpcRequest("admin:give-item", { userId: id, itemId: "drop table" })).toThrow();
    expect(parseIpcRequest("admin:vip-links", { paymentLink: "https://buy.stripe.com/test_abc", manageLink: "" })).toBeTruthy();
    expect(() => parseIpcRequest("admin:vip-links", { paymentLink: "javascript:alert(1)", manageLink: "" })).toThrow();
    expect(() => parseIpcRequest("admin:vip-links", { paymentLink: "http://buy.stripe.com/x", manageLink: "" })).toThrow();
    expect(parseIpcRequest("admin:discord-invite", { link: "https://discord.gg/AbC123" })).toBeTruthy();
    expect(parseIpcRequest("admin:discord-invite", { link: "https://discord.com/invite/AbC-123" })).toBeTruthy();
    expect(parseIpcRequest("admin:discord-invite", { link: "" })).toBeTruthy();
    expect(() => parseIpcRequest("admin:discord-invite", { link: "https://evil.test/discord.gg/x" })).toThrow();
    expect(() => parseIpcRequest("admin:discord-invite", { link: "javascript:alert(1)" })).toThrow();
    expect(() => parseIpcRequest("admin:discord-invite", { link: "http://discord.gg/AbC123" })).toThrow();
  });
  it("tidies pasted Discord invites and rejects anything else", () => {
    expect(normalizeDiscordInvite("discord.gg/AbC123")).toBe("https://discord.gg/AbC123");
    expect(normalizeDiscordInvite(" http://Discord.gg/AbC123/ ")).toBe("https://discord.gg/AbC123");
    expect(normalizeDiscordInvite("https://www.discord.com/invite/AbC123")).toBe("https://www.discord.com/invite/AbC123");
    expect(normalizeDiscordInvite("")).toBe("");
    expect(normalizeDiscordInvite("https://discord.gg.evil.test/AbC123")).toBeNull();
    expect(normalizeDiscordInvite("https://discord.gg/AbC123?x=1")).toBeNull();
    expect(normalizeDiscordInvite("hello")).toBeNull();
  });
  it("profile changes take only well-formed values", () => {
    expect(parseIpcRequest("profile:act", { action: "username", name: "Trend.Fox" })).toBeTruthy();
    expect(() => parseIpcRequest("profile:act", { action: "username", name: "x".repeat(13) })).toThrow();
    expect(parseIpcRequest("profile:act", { action: "avatar", data: "data:image/webp;base64,UklGRg==" })).toBeTruthy();
    expect(() => parseIpcRequest("profile:act", { action: "avatar", data: "https://example.test/a.png" })).toThrow();
    expect(parseIpcRequest("profile:act", { action: "banner", id: null })).toBeTruthy();
    expect(() => parseIpcRequest("profile:act", { action: "theme", id: "banner.01" })).toThrow();
    expect(() => parseIpcRequest("profile:act", { action: "claim", ids: ["theme.x"] })).toThrow();
    expect(() => parseIpcRequest("profile:act", { action: "grant", id: "banner.vip" })).toThrow();
  });
  it("people management and access requests take only known roles and sane values", () => {
    const id = "00000000-0000-4000-8000-000000000003";
    expect(parseIpcRequest("viewer:create", { email: "a@b.co", password: "x".repeat(10), role: "co_owner" })).toBeTruthy();
    expect(() => parseIpcRequest("viewer:create", { email: "a@b.co", password: "x".repeat(10), role: "owner" })).toThrow();
    expect(() => parseIpcRequest("viewer:set-role", { userId: id, role: "owner" })).toThrow();
    expect(parseIpcRequest("access:request", { email: "a@b.co", password: "x".repeat(10), name: "Sam" })).toBeTruthy();
    expect(() => parseIpcRequest("access:request", { email: "a@b.co", password: "x".repeat(10), name: "" })).toThrow();
    expect(() => parseIpcRequest("access:request", { email: "a@b.co", password: "x".repeat(10), name: "Sam", note: "x".repeat(301) })).toThrow();
    expect(parseIpcRequest("access:decide", { userId: id, approve: true })).toEqual({ userId: id, approve: true });
    expect(parseIpcRequest("own:link-youtube", { handle: null })).toEqual({ handle: null });
    expect(() => parseIpcRequest("own:disconnect", { accountId: "x" })).toThrow();
  });
  it("viewer logins need an id, and usage sync takes only page ids with whole seconds", () => {
    const id = "00000000-0000-4000-8000-000000000003";
    expect(parseIpcRequest("viewer:create", { email: "a@b.co", password: "x".repeat(10), name: "Sam" })).toBeTruthy();
    expect(() => parseIpcRequest("viewer:create", { email: "a@b.co", password: "short" })).toThrow();
    expect(() => parseIpcRequest("viewer:create", { email: "a@b.co", password: "x".repeat(10), name: "x".repeat(41) })).toThrow();
    expect(parseIpcRequest("viewer:remove", { userId: id })).toEqual({ userId: id });
    expect(() => parseIpcRequest("viewer:remove", undefined)).toThrow();
    expect(() => parseIpcRequest("viewer:details", { userId: "not-an-id" })).toThrow();
    expect(() => parseIpcRequest("viewer:set-password", { userId: id, password: "123" })).toThrow();
    expect(parseIpcRequest("usage:sync", { pages: { overview: 60, "trending-now": 5 } })).toBeTruthy();
    expect(() => parseIpcRequest("usage:sync", { pages: { "Bad Page": 5 } })).toThrow();
    expect(() => parseIpcRequest("usage:sync", { pages: { overview: 1.5 } })).toThrow();
    expect(() => parseIpcRequest("usage:sync", { pages: Object.fromEntries(Array.from({ length: 81 }, (_, i) => [`p${i}`, 1])) })).toThrow();
  });
  it("feedback needs a known type and 5-4,000 characters", () => {
    expect(parseIpcRequest("feedback:send", { kind: "idea", message: "Add a dark mode" })).toBeTruthy();
    expect(() => parseIpcRequest("feedback:send", { kind: "spam", message: "Add a dark mode" })).toThrow();
    expect(() => parseIpcRequest("feedback:send", { kind: "bug", message: "hi" })).toThrow();
    expect(() => parseIpcRequest("feedback:send", { kind: "bug", message: "x".repeat(4001) })).toThrow();
    expect(() => parseIpcRequest("feedback:send", { kind: "bug", message: "valid text", extra: 1 })).toThrow();
  });
  it("settings accept the new display and pop-up options only in range", () => {
    expect(parseIpcRequest("settings:set", { fullscreen: true, dailyDigest: false, digestHour: 7, liveAlerts: true })).toBeTruthy();
    expect(() => parseIpcRequest("settings:set", { digestHour: 24 })).toThrow();
  });
  it("tracked accounts take only a YouTube/Twitch handle, link or id", () => {
    expect(parseIpcRequest("tracked:add", { platform: "youtube", input: "@TestChannel" })).toBeTruthy();
    expect(parseIpcRequest("tracked:add", { platform: "twitch", input: "https://www.twitch.tv/test_streamer" })).toBeTruthy();
    expect(parseIpcRequest("tracked:add", { platform: "kick", input: "kick.com/teststreamer" })).toBeTruthy();
    expect(() => parseIpcRequest("tracked:add", { platform: "tiktok", input: "test" })).toThrow();
    expect(() => parseIpcRequest("tracked:add", { platform: "youtube", input: "https://evil.example/@x" })).toThrow();
    expect(() => parseIpcRequest("tracked:remove", { id: "not-a-uuid" })).toThrow();
    expect(parseIpcRequest("data:query", { view: "highlights", platform: "twitch", trackedOnly: true })).toBeTruthy();
    expect(() => parseIpcRequest("data:query", { view: "highlights", platform: "x" })).toThrow();
  });
  it("viewer logins need a real email and a 10-72 character password", () => {
    expect(parseIpcRequest("viewer:create", { email: "friend@example.test", password: "long-enough-pw" })).toBeTruthy();
    expect(() => parseIpcRequest("viewer:create", { email: "friend@example.test", password: "short" })).toThrow();
    expect(() => parseIpcRequest("viewer:create", { email: "not-an-email", password: "long-enough-pw" })).toThrow();
    expect(() => parseIpcRequest("viewer:create", { email: "friend@example.test", password: "long-enough-pw", role: "owner" })).toThrow();
  });
  it("accepts only known data queries and filters", () => {
    expect(parseIpcRequest("data:query", { view: "items", platform: "youtube", stage: "emerging", limit: 50 })).toBeTruthy();
    expect(() => parseIpcRequest("data:query", { view: "raw_sql", sql: "select 1" })).toThrow();
    expect(() => parseIpcRequest("data:query", { view: "items", platform: "myspace" })).toThrow();
    expect(() => parseIpcRequest("data:query", { view: "items", genre: "x'; drop table" })).toThrow();
    expect(() => parseIpcRequest("data:query", { view: "items", extra: 1 })).toThrow();
    expect(() => parseIpcRequest("auth:sign-in", { email: "not-an-email", password: "x" })).toThrow();
  });
  it("validates saved, alerts, history and settings payloads", () => {
    const id = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e";
    expect(parseIpcRequest("saved:set", { entityType: "item", entityId: id, saved: true })).toBeTruthy();
    expect(() => parseIpcRequest("saved:set", { entityType: "ai_result", entityId: id, saved: true })).toThrow();
    expect(() => parseIpcRequest("saved:set", { entityType: "item", entityId: "1 or 1=1", saved: true })).toThrow();
    expect(parseIpcRequest("data:query", { view: "item_history", itemId: id })).toBeTruthy();
    expect(() => parseIpcRequest("data:query", { view: "topic_history", topicId: "abc" })).toThrow();
    expect(parseIpcRequest("alerts:mark-read", {})).toEqual({});
    expect(() => parseIpcRequest("alerts:mark-read", { ids: [-1] })).toThrow();
    expect(() => parseIpcRequest("alerts:set-rule", { kind: "ai_discovery", enabled: true })).toThrow();
    expect(parseIpcRequest("settings:set", { closeToTray: false })).toEqual({ closeToTray: false });
    expect(() => parseIpcRequest("settings:set", { minImportance: 9 })).toThrow();
    expect(() => parseIpcRequest("settings:set", { autoUpdateUrl: "x" })).toThrow();
  });
  it("rejects unsafe URLs for shell:open-external", () => {
    expect(() => parseIpcRequest("shell:open-external", { url: "file:///etc/passwd" })).toThrow();
    expect(parseIpcRequest("shell:open-external", { url: "https://twitch.tv" })).toEqual({ url: "https://twitch.tv" });
  });
});
