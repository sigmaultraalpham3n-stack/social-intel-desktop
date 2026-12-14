/** Formatting helpers. A missing value is always shown as "Not available", never as 0. */
export const NA = "Not available";

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function fmtNum(v: unknown): string {
  const n = num(v);
  if (n === null) return NA;
  const abs = Math.abs(n);
  if (abs >= 1e9) return `${(n / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (abs >= 1e4) return `${(n / 1e3).toFixed(0)}K`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return abs < 10 && !Number.isInteger(n) ? n.toFixed(1) : Math.round(n).toString();
}

export function fmtRate(v: unknown, unit: string): string {
  const n = num(v);
  return n === null ? NA : `${n >= 0 ? "+" : ""}${fmtNum(n)} ${unit}/h`;
}

export function fmtPct(v: unknown): string {
  const n = num(v);
  return n === null ? NA : `${(n * 100).toFixed(1)}%`;
}

export function timeAgo(v: unknown): string {
  if (typeof v !== "string") return NA;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return NA;
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export const PLATFORM_LABEL: Record<string, string> = {
  youtube: "YouTube", twitch: "Twitch", x: "X", threads: "Threads", instagram: "Instagram", facebook: "Facebook",
  pinterest: "Pinterest", tiktok: "TikTok", reddit: "Reddit", kick: "Kick",
};
export const TYPE_LABEL: Record<string, string> = {
  video: "Video", short: "Short", livestream: "Live stream", clip: "Clip", post: "Post", reel: "Reel", image: "Image", vod: "VOD",
};
export const STAGE_LABEL: Record<string, string> = { established: "Established", emerging: "Emerging", early: "Early-stage" };
