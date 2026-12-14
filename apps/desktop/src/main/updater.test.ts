import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: {}, shell: {} }));
vi.mock("./background", () => ({ markQuitting: () => undefined }));
const { compareVersions, parseManifest, pickRelease, RELEASE_REPO } = await import("./updater");

const dl = (name: string, repo = RELEASE_REPO) => ({ name, browser_download_url: `https://github.com/${repo}/releases/download/v0.2.0/${name}` });

describe("online updater", () => {
  it("compares versions numerically", () => {
    expect(compareVersions("0.1.10", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("0.2.0", "0.2.0")).toBe(0);
    expect(compareVersions("0.1.0", "1.0.0")).toBeLessThan(0);
  });
  it("offers only a newer, published release from the official download repository", () => {
    const rel = { tag_name: "v0.2.0", assets: [dl("SocialIntel-Setup-0.2.0.exe"), dl("latest.json"), dl("SocialIntel-Setup.exe")] };
    expect(pickRelease(rel, "0.1.8")).toMatchObject({ version: "0.2.0" });
    expect(pickRelease(rel, "0.2.0")).toBeNull();
    expect(pickRelease({ ...rel, draft: true }, "0.1.8")).toBeNull();
    expect(pickRelease({ ...rel, prerelease: true }, "0.1.8")).toBeNull();
    expect(pickRelease({ ...rel, tag_name: "v0.2.0-beta" }, "0.1.8")).toBeNull();
    expect(pickRelease({ ...rel, assets: [dl("SocialIntel-Setup-0.2.0.exe")] }, "0.1.8")).toBeNull(); // no checksum file
    expect(pickRelease({ ...rel, assets: [dl("SocialIntel-Setup-0.2.0.exe", "someone/else"), dl("latest.json")] }, "0.1.8")).toBeNull();
  });
  it("accepts only a well-formed checksum file for that exact version", () => {
    const sha512 = `${"A".repeat(86)}==`;
    const ok = { version: "0.2.0", file: "SocialIntel-Setup-0.2.0.exe", sha512, size: 120_000_000 };
    expect(parseManifest(ok, "0.2.0")).toEqual(ok);
    expect(parseManifest({ ...ok, version: "0.2.1" }, "0.2.0")).toBeNull();
    expect(parseManifest({ ...ok, file: "..\\evil.exe" }, "0.2.0")).toBeNull();
    expect(parseManifest({ ...ok, sha512: "abc" }, "0.2.0")).toBeNull();
    expect(parseManifest({ ...ok, size: 5 }, "0.2.0")).toBeNull();
    expect(parseManifest(null, "0.2.0")).toBeNull();
  });
});
