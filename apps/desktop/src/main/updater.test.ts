import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: {}, shell: {} }));
vi.mock("./background", () => ({ markQuitting: () => undefined }));
const { compareVersions, findNewerInstaller } = await import("./updater");

describe("local updater", () => {
  it("compares versions numerically", () => {
    expect(compareVersions("0.1.10", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("0.2.0", "0.2.0")).toBe(0);
    expect(compareVersions("0.1.0", "1.0.0")).toBeLessThan(0);
  });
  it("picks the newest folder that actually holds its installer, ignoring junk and older versions", () => {
    const files = new Set(["0.1.0", "0.1.2", "0.1.3"].map((v) => `SocialIntel-Setup-${v}.exe`));
    const found = findNewerInstaller("R", "0.1.1", () => ["0.1.0", "0.1.2", "0.1.3", "0.1.9", "notes", "..\\evil"], (p) => [...files].some((f) => p.endsWith(f)));
    expect(found?.version).toBe("0.1.3");
    expect(findNewerInstaller("R", "0.1.3", () => ["0.1.3"], () => true)).toBeNull();
    expect(findNewerInstaller("R", "0.1.0", () => { throw new Error("missing"); })).toBeNull();
  });
});
