/** A point of a video's audience-retention curve (YouTube Analytics): at 0..1 of the video, ratio of viewers still watching. */
export interface RetentionPoint { at: number; ratio: number; relative: number | null }

/** Keeps only well-formed retention points (at 0..1, ratio >= 0); null when there is no curve. */
export function retentionPoints(v: unknown): RetentionPoint[] | null {
  if (!Array.isArray(v)) return null;
  const pts = v.flatMap((p) => {
    if (!p || typeof p !== "object") return [];
    const o = p as Record<string, unknown>;
    const at = typeof o["at"] === "number" ? o["at"] : NaN;
    const ratio = typeof o["ratio"] === "number" ? o["ratio"] : NaN;
    if (!Number.isFinite(at) || at < 0 || at > 1 || !Number.isFinite(ratio) || ratio < 0) return [];
    const rel = typeof o["relative"] === "number" ? o["relative"] : null;
    return [{ at, ratio, relative: rel !== null && Number.isFinite(rel) ? rel : null }];
  });
  return pts.length ? pts.sort((x, y) => x.at - y.at) : null;
}

