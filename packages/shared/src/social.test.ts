import { describe, expect, it } from "vitest";
import { normalizeSocial } from "./social";

describe("social links", () => {
  it("cleans up pasted links", () => {
    expect(normalizeSocial("tiktok", "tiktok.com/@trend.scope?lang=en")).toBe("https://tiktok.com/@trend.scope");
    expect(normalizeSocial("youtube", "http://www.YouTube.com/@Trendscope/")).toBe("https://www.youtube.com/@Trendscope");
    expect(normalizeSocial("youtube", "https://m.youtube.com/@abc")).toBe("https://www.youtube.com/@abc");
    expect(normalizeSocial("instagram", "instagram.com/trendscope/")).toBe("https://instagram.com/trendscope");
    expect(normalizeSocial("discord", "discord.gg/AbC123")).toBe("https://discord.gg/AbC123");
    expect(normalizeSocial("tiktok", "  ")).toBe("");
  });
  it("refuses links to other sites or the wrong platform", () => {
    expect(normalizeSocial("tiktok", "https://youtube.com/@x")).toBeNull();
    expect(normalizeSocial("youtube", "https://youtube.com/watch")).toBeNull();
    expect(normalizeSocial("instagram", "https://evil.com/instagram.com/x")).toBeNull();
    expect(normalizeSocial("discord", "https://discord.gg/abc/../x")).toBeNull();
  });
});
