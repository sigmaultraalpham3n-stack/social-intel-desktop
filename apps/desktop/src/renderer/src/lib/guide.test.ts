import { describe, expect, it } from "vitest";
import { inline, parseGuide } from "./guide";
import realGuide from "../../../../../../docs/GETTING_STARTED.md?raw";

describe("guide reader", () => {
  it("reads headings, paragraphs and nested lists", () => {
    const g = parseGuide("# T\n\nIntro line\n\n## 1. First\n\n1. Do this.\n2. Then:\n   1. a\n   2. b\n3. Done.\n\n- x\n  - y\n\nAfter.\n");
    expect(g.title).toBe("T");
    expect(g.intro).toEqual([{ kind: "p", text: "Intro line" }]);
    expect(g.sections[0]!.id).toBe("first");
    const [list, bullets, after] = g.sections[0]!.blocks;
    expect(list).toMatchObject({ kind: "list", ordered: true });
    if (list?.kind !== "list") throw new Error("not a list");
    expect(list.items.map((x) => x.text)).toEqual(["Do this.", "Then:", "Done."]);
    expect(list.items[1]!.children[0]).toMatchObject({ kind: "list", ordered: true, items: [{ text: "a" }, { text: "b" }] });
    expect(bullets).toMatchObject({ kind: "list", ordered: false, items: [{ text: "x", children: [{ kind: "list", items: [{ text: "y" }] }] }] });
    expect(after).toEqual({ kind: "p", text: "After." });
  });
  it("splits bold text and links", () => {
    expect(inline("Click **Next** then see **https://example.test/a** or https://example.test/b.")).toEqual([
      { t: "text", v: "Click " }, { t: "bold", v: "Next" }, { t: "text", v: " then see " }, { t: "link", v: "https://example.test/a" },
      { t: "text", v: " or " }, { t: "link", v: "https://example.test/b." }, 
    ]);
  });
  it("parses the real getting-started guide into all its sections", () => {
    const g = parseGuide(realGuide);
    expect(g.sections.length).toBeGreaterThanOrEqual(14);
    expect(g.sections.map((s) => s.id)).toEqual(expect.arrayContaining(["download-the-app", "install-it", "link-your-accounts-in-performance"]));
    for (const s of g.sections) expect(s.blocks.length, s.title).toBeGreaterThan(0);
  });
});
