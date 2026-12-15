import { describe, expect, it } from "vitest";
import { THEMES } from "@sid/shared";
import { themeTokens } from "./theme";

describe("themes", () => {
  it("the two built-in themes use the stylesheet; every other one sets all colour tokens", () => {
    expect(themeTokens(THEMES.find((t) => t.id === "theme.dark")!)).toEqual({});
    expect(themeTokens(THEMES.find((t) => t.id === "theme.light")!)).toEqual({});
    for (const t of THEMES.filter((x) => x.source === "unlock")) {
      const k = themeTokens(t);
      expect(Object.keys(k)).toHaveLength(15);
      expect(k["--bg"]).toBe(t.bg);
      expect(k["--accent"]).toBe(t.accent);
      for (const c of [t.bg, t.surface, t.text, t.sub, t.accent, t.accent2]) expect(c, `${t.id} ${c}`).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
  it("has 34 themes with unique names, 2 free and the rest unlockable", () => {
    expect(THEMES).toHaveLength(34);
    expect(new Set(THEMES.map((t) => t.name)).size).toBe(34);
    expect(THEMES.filter((t) => t.source === "free").map((t) => t.id)).toEqual(["theme.dark", "theme.light"]);
  });
});
