import { describe, expect, it } from "vitest";
import { isSafeExternalUrl } from "./url";
import { IPC_CHANNELS, parseIpcRequest } from "./ipc";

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
    expect(IPC_CHANNELS.sort()).toEqual(["app:get-info", "shell:open-external"]);
  });
  it("rejects unsafe URLs for shell:open-external", () => {
    expect(() => parseIpcRequest("shell:open-external", { url: "file:///etc/passwd" })).toThrow();
    expect(parseIpcRequest("shell:open-external", { url: "https://twitch.tv" })).toEqual({ url: "https://twitch.tv" });
  });
});
