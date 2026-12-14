/**
 * A tiny, safe Markdown reader for the in-app Guide (docs/GETTING_STARTED.md is the single source for the app, the
 * docs folder and the Discord posts). Supports exactly what that file uses: "#"/"##" headings, paragraphs, "-" and
 * "1." lists (nested by indentation) and **bold**. It returns plain data; React renders it, so no HTML is injected.
 */
export type Block =
  | { kind: "p"; text: string }
  | { kind: "list"; ordered: boolean; items: { text: string; children: Block[] }[] };
export interface GuideSection { id: string; title: string; blocks: Block[] }
export interface Guide { title: string; intro: Block[]; sections: GuideSection[] }

const slug = (t: string) => t.toLowerCase().replace(/^\d+\.\s*/, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const LIST = /^(\s*)(-|\d+\.)\s+(.*)$/;

function parseBlocks(lines: string[]): Block[] {
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const m = LIST.exec(line);
    if (m) {
      const indent = m[1]!.length;
      const ordered = m[2] !== "-";
      const items: { text: string; children: Block[] }[] = [];
      while (i < lines.length) {
        const l = lines[i]!;
        if (!l.trim()) {
          // A blank line ends the list unless the next line continues it at the same or deeper indent.
          const next = lines.slice(i + 1).find((x) => x.trim());
          const nm = next ? LIST.exec(next) : null;
          if (!nm || nm[1]!.length < indent) break;
          i++;
          continue;
        }
        const lm = LIST.exec(l);
        const lead = l.length - l.trimStart().length;
        if (lm && lm[1]!.length === indent && (lm[2] !== "-") === ordered) {
          items.push({ text: lm[3]!, children: [] });
          i++;
        } else if (lead > indent && items.length) {
          const sub: string[] = [];
          while (i < lines.length && (lines[i]!.trim() === "" || lines[i]!.length - lines[i]!.trimStart().length > indent)) {
            const nextNonBlank = lines.slice(i).find((x) => x.trim());
            if (lines[i]!.trim() === "" && (!nextNonBlank || nextNonBlank.length - nextNonBlank.trimStart().length <= indent)) break;
            sub.push(lines[i]!);
            i++;
          }
          items[items.length - 1]!.children.push(...parseBlocks(sub));
        } else break;
      }
      out.push({ kind: "list", ordered, items });
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i]!.trim() && !LIST.exec(lines[i]!) && !lines[i]!.startsWith("#")) para.push(lines[i++]!.trim());
    if (para.length) out.push({ kind: "p", text: para.join(" ") });
    else i++;
  }
  return out;
}

export function parseGuide(md: string): Guide {
  const lines = md.replace(/\r\n/g, "\n").split("\n");
  let title = "Guide";
  const intro: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];
  for (const line of lines) {
    if (line.startsWith("# ")) title = line.slice(2).trim();
    else if (line.startsWith("## ")) sections.push({ title: line.slice(3).trim(), lines: [] });
    else if (sections.length) sections[sections.length - 1]!.lines.push(line);
    else intro.push(line);
  }
  return {
    title,
    intro: parseBlocks(intro),
    sections: sections.map((s) => ({ id: slug(s.title), title: s.title, blocks: parseBlocks(s.lines) })),
  };
}

/** Splits text into plain, **bold** and link runs. */
export function inline(text: string): { t: "text" | "bold" | "link"; v: string }[] {
  const out: { t: "text" | "bold" | "link"; v: string }[] = [];
  for (const part of text.split(/(\*\*[^*]+\*\*)/g)) {
    if (!part) continue;
    if (part.startsWith("**") && part.endsWith("**")) {
      const v = part.slice(2, -2);
      out.push({ t: /^https:\/\/\S+$/.test(v) ? "link" : "bold", v });
      continue;
    }
    for (const p of part.split(/(https:\/\/[^\s)]+)/g)) if (p) out.push({ t: p.startsWith("https://") ? "link" : "text", v: p });
  }
  return out;
}
