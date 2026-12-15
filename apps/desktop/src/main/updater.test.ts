import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: {}, shell: {} }));
vi.mock("./background", () => ({ markQuitting: () => undefined }));
const { compareVersions, parseManifest, pickRelease, updateCandidates, RELEASE_REPO, RELEASE_REPO_NEW } = await import("./updater");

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
  it("trusts the download repository under its old and new name only", () => {
    const rel = (repo: string) => ({ tag_name: "v0.2.0", assets: [dl("Trendscope-Setup-0.2.0.exe", repo), dl("latest.json", repo)] });
    expect(pickRelease(rel(RELEASE_REPO_NEW), "0.1.8")).not.toBeNull();
    expect(pickRelease(rel(RELEASE_REPO), "0.1.8")).not.toBeNull();
    expect(pickRelease(rel("sigmaultraalpham3n-stack/trendscope-evil"), "0.1.8")).toBeNull();
  });
  it("prefers the Trendscope installer and still reads releases from before the rename", () => {
    const both = { tag_name: "v0.2.0", assets: [dl("SocialIntel-Setup-0.2.0.exe"), dl("Trendscope-Setup-0.2.0.exe"), dl("latest.json")] };
    expect(pickRelease(both, "0.1.8")?.installerUrl).toMatch(/Trendscope-Setup-0\.2\.0\.exe$/);
    const legacy = { tag_name: "v0.2.0", assets: [dl("SocialIntel-Setup-0.2.0.exe"), dl("latest.json")] };
    expect(pickRelease(legacy, "0.1.8")?.installerUrl).toMatch(/SocialIntel-Setup-0\.2\.0\.exe$/);
  });
  it("accepts only a well-formed checksum file for that exact version", () => {
    const sha512 = `${"A".repeat(86)}==`;
    const ok = { version: "0.2.0", file: "SocialIntel-Setup-0.2.0.exe", sha512, size: 120_000_000 };
    expect(parseManifest(ok, "0.2.0")).toEqual({ ...ok, file: "Trendscope-Setup-0.2.0.exe" });
    expect(parseManifest({ ...ok, file: "Trendscope-Setup-0.2.0.exe" }, "0.2.0")).toEqual({ ...ok, file: "Trendscope-Setup-0.2.0.exe" });
    expect(parseManifest({ ...ok, version: "0.2.1" }, "0.2.0")).toBeNull();
    expect(parseManifest({ ...ok, file: "..\\evil.exe" }, "0.2.0")).toBeNull();
    expect(parseManifest({ ...ok, sha512: "abc" }, "0.2.0")).toBeNull();
    expect(parseManifest({ ...ok, size: 5 }, "0.2.0")).toBeNull();
    expect(parseManifest(null, "0.2.0")).toBeNull();
  });
  it("keeps publishing the files that copies from before the rename (0.2.0) look for", () => {
    const yml = readFileSync(join(__dirname, "../../../../.github/workflows/release.yml"), "utf8");
    expect(yml).toContain('cp "$DIR/Trendscope-Setup-$VERSION.exe" "$DIR/SocialIntel-Setup-$VERSION.exe"');
    expect(yml).toMatch(/"\$DIR\/SocialIntel-Setup-\$VERSION\.exe" "\$DIR\/SocialIntel-Setup\.exe" "\$DIR\/latest\.json"/);
    expect(yml).toMatch(/"\$DIR\/Trendscope-Setup-\$VERSION\.exe" "\$DIR\/Trendscope-Setup\.exe"/);
    const manifestScript = readFileSync(join(__dirname, "../../../../scripts/release-manifest.mjs"), "utf8");
    expect(manifestScript).toContain("const file = `SocialIntel-Setup-${version}.exe`;");
  });
  it("takes a held (pre-release) version only when the rollout allows this person", () => {
    const rel = { tag_name: "v0.3.0", prerelease: true, assets: [dl("Trendscope-Setup-0.3.0.exe", RELEASE_REPO_NEW), dl("latest.json", RELEASE_REPO_NEW)] };
    expect(pickRelease(rel, "0.2.2")).toBeNull();
    expect(pickRelease(rel, "0.2.2", { allowPrerelease: true })).toMatchObject({ version: "0.3.0", early: true });
    expect(pickRelease({ ...rel, prerelease: false }, "0.2.2")).toMatchObject({ early: false });
  });
  it("picks update candidates from the download page and the rollout", () => {
    // Everyone has 0.3.0; nothing from the rollout.
    expect(updateCandidates("0.2.2", "0.3.0", null)).toEqual(["0.3.0"]);
    // A beta tester also gets 0.3.1, newest first.
    expect(updateCandidates("0.2.2", "0.3.0", { allowed: ["0.3.1"], blocked: [] })).toEqual(["0.3.1", "0.3.0"]);
    // Paused / held back from this person: not even if the download page shows it as latest.
    expect(updateCandidates("0.2.2", "0.3.0", { allowed: [], blocked: ["0.3.0"] })).toEqual([]);
    // Nothing older or equal, nothing malformed.
    expect(updateCandidates("0.3.1", "0.3.0", { allowed: ["0.3.1", "0.2.9", "x"], blocked: [] })).toEqual([]);
  });
  it("publishes new versions held unless the run says everyone now", () => {
    const yml = readFileSync(join(__dirname, "../../../../.github/workflows/release.yml"), "utf8");
    expect(yml).toMatch(/default: held/);
    expect(yml).toContain("FLAGS=(--prerelease --latest=false)");
  });
});
