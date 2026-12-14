import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: {}, shell: {} }));
vi.mock("./background", () => ({ markQuitting: () => undefined }));
const { INSTALLER_ARGS } = await import("./updater");

const root = join(__dirname, "../..");
const builderYml = readFileSync(join(root, "electron-builder.yml"), "utf8");

/** Sizes stored in an .ico file's directory (0 in the header means 256). */
function icoSizes(file: string): number[] {
  const buf = readFileSync(join(root, "build", file));
  expect(buf.readUInt16LE(2)).toBe(1);
  return Array.from({ length: buf.readUInt16LE(4) }, (_, i) => buf.readUInt8(6 + 16 * i) || 256);
}

describe("installer, icon and desktop shortcut", () => {
  it("always creates the desktop shortcut under a stable name and runs the custom install step", () => {
    expect(builderYml).toMatch(/^\s+createDesktopShortcut: always$/m);
    expect(builderYml).toMatch(/^\s+shortcutName: Trendscope$/m);
    expect(builderYml).toMatch(/^appId: app\.socialintel\.desktop$/m); // never change: installs and updates are matched by it
    expect(builderYml).toMatch(/^\s+include: build\/installer\.nsh$/m);
    const nsh = readFileSync(join(root, "build/installer.nsh"), "utf8");
    expect(nsh).toMatch(/!macro customInstall[\s\S]*CreateShortCut "\$newDesktopLink" "\$appExe"/);
    // Old "Social Intel" shortcuts are removed so nobody ends up with two icons after the rename.
    expect(nsh).toContain('Delete "$DESKTOP\\Social Intel.lnk"');
    expect(nsh).toContain('Delete "$SMPROGRAMS\\Social Intel.lnk"');
  });

  it("uses the multi-size icon for the exe and installer", () => {
    expect(builderYml).toMatch(/^\s+icon: build\/icon\.ico$/m);
    expect(builderYml).toMatch(/^\s+installerIcon: build\/icon\.ico$/m);
    expect(icoSizes("icon.ico")).toEqual([16, 20, 24, 32, 40, 48, 64, 96, 128, 256]);
    expect(icoSizes("tray.ico")).toEqual([16, 20, 24, 32, 40, 48]);
  });

  it("runs in-app updates as updates so shortcuts are kept", () => {
    expect(INSTALLER_ARGS).toContain("--updated");
  });
});
