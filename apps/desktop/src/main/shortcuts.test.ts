import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
vi.mock("electron", () => ({ app: {}, shell: {} }));
const { isOurShortcut } = await import("./shortcuts");

const EXE = "C:\\Users\\Pat\\AppData\\Local\\Programs\\Trendscope\\Trendscope.exe";

describe("desktop and taskbar shortcuts", () => {
  it("knows its own shortcuts by the exe they open", () => {
    expect(isOurShortcut("Trendscope.lnk", EXE, EXE)).toBe(true);
    expect(isOurShortcut("Anything.lnk", EXE.toLowerCase().replace(/\\/g, "/"), EXE)).toBe(true);
    expect(isOurShortcut("Trendscope.lnk", "D:\\Apps\\Trendscope\\Trendscope.exe", EXE)).toBe(true);
    expect(isOurShortcut("Chrome.lnk", "C:\\Program Files\\Google\\Chrome\\chrome.exe", EXE)).toBe(false);
    // The old "Social Intel.exe" is gone after the rename, so a pin to it doesn't count.
    expect(isOurShortcut("Social Intel.lnk", "C:\\x\\Social Intel.exe", EXE)).toBe(false);
  });
  it("falls back to the name when Windows can't read the target", () => {
    expect(isOurShortcut("Trendscope.lnk", null, EXE)).toBe(true);
    expect(isOurShortcut("Trendscope (2).lnk", null, EXE)).toBe(true);
    expect(isOurShortcut("Other.lnk", null, EXE)).toBe(false);
  });
  it("the installer asks about the desktop icon on fresh installs and remembers the answer for updates", () => {
    const nsh = readFileSync(join(__dirname, "../../build/installer.nsh"), "utf8");
    expect(nsh).toMatch(/!macro customPageAfterChangeDir[\s\S]*Page custom tsShortcutsPage tsShortcutsLeave/);
    expect(nsh).toMatch(/Function tsShortcutsPage\s+\$\{if\} \$\{isUpdated\}\s+Abort/);
    expect(nsh).toContain('WriteRegStr HKCU "Software\\Trendscope" "DesktopShortcut" "0"');
    expect(nsh).toMatch(/!macro customInstall\s[\s\S]*ReadRegStr \$R9 HKCU "Software\\Trendscope" "DesktopShortcut"[\s\S]*Delete "\$newDesktopLink"/);
  });
});
