import type { BorderDef } from "@sid/shared";

/** The animated ring of a profile banner border, drawn inside its parent's rounded edge (parent: position relative). */
export function BorderFrame({ border }: { border: BorderDef }) {
  const [c1, c2, c3] = border.colors;
  return <span className={`bframe bframe-${border.style}`} style={{ ["--c1" as string]: c1, ["--c2" as string]: c2, ["--c3" as string]: c3 }} aria-hidden />;
}
