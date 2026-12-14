import { describe, expect, it } from "vitest";
import { accountKey, parseAccountInput } from "./accounts";

describe("parseAccountInput (TEST DATA)", () => {
  it("reads YouTube handles, links and channel ids", () => {
    expect(parseAccountInput("youtube", "@TestChannel")).toEqual({ platform: "youtube", by: "handle", value: "@TestChannel" });
    expect(parseAccountInput("youtube", "testchannel")).toEqual({ platform: "youtube", by: "handle", value: "@testchannel" });
    expect(parseAccountInput("youtube", "https://www.youtube.com/@TestChannel/videos")).toEqual({ platform: "youtube", by: "handle", value: "@TestChannel" });
    expect(parseAccountInput("youtube", "youtube.com/@TestChannel")).toEqual({ platform: "youtube", by: "handle", value: "@TestChannel" });
    expect(parseAccountInput("youtube", "https://youtube.com/channel/UCabcdefghijklmnopqrstuv")).toEqual({ platform: "youtube", by: "id", value: "UCabcdefghijklmnopqrstuv" });
    expect(parseAccountInput("youtube", "UCabcdefghijklmnopqrstuv")).toEqual({ platform: "youtube", by: "id", value: "UCabcdefghijklmnopqrstuv" });
  });
  it("reads Twitch logins and links, lower-cased", () => {
    expect(parseAccountInput("twitch", "Test_Streamer")).toEqual({ platform: "twitch", by: "login", value: "test_streamer" });
    expect(parseAccountInput("twitch", "https://www.twitch.tv/Test_Streamer/videos")).toEqual({ platform: "twitch", by: "login", value: "test_streamer" });
    expect(parseAccountInput("twitch", "@test_streamer")).toEqual({ platform: "twitch", by: "login", value: "test_streamer" });
  });
  it("reads Kick channel names and links, lower-cased", () => {
    expect(parseAccountInput("kick", "Test-Streamer")).toEqual({ platform: "kick", by: "slug", value: "test-streamer" });
    expect(parseAccountInput("kick", "https://kick.com/Test_Streamer")).toEqual({ platform: "kick", by: "slug", value: "test_streamer" });
    expect(parseAccountInput("kick", "kick.com/teststreamer")).toEqual({ platform: "kick", by: "slug", value: "teststreamer" });
    expect(parseAccountInput("kick", "https://www.twitch.tv/teststreamer")).toBeNull();
  });
  it("rejects other sites, junk and the wrong platform's link", () => {
    expect(parseAccountInput("youtube", "https://evil.example/@x")).toBeNull();
    expect(parseAccountInput("youtube", "https://www.twitch.tv/test")).toBeNull();
    expect(parseAccountInput("twitch", "https://www.youtube.com/@test")).toBeNull();
    expect(parseAccountInput("twitch", "a b")).toBeNull();
    expect(parseAccountInput("youtube", "")).toBeNull();
    expect(parseAccountInput("youtube", "https://www.youtube.com/watch?v=abc")).toBeNull();
  });
  it("gives one key for different spellings of the same handle", () => {
    expect(accountKey(parseAccountInput("youtube", "@TestChannel")!)).toBe(accountKey(parseAccountInput("youtube", "youtube.com/@testchannel")!));
  });
});
