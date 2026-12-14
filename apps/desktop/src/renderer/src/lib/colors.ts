/** Platform and series colours. Values are CSS variables so they follow the active theme. */
export const PLATFORM_COLOR: Record<string, string> = {
  youtube: "var(--p-youtube)",
  twitch: "var(--p-twitch)",
  tiktok: "var(--p-tiktok)",
  x: "var(--p-x)",
  instagram: "var(--p-instagram)",
  facebook: "var(--p-facebook)",
  threads: "var(--p-threads)",
  pinterest: "var(--p-pinterest)",
  reddit: "var(--p-reddit)",
  kick: "var(--p-kick)",
};
export const platformColor = (p: unknown) => PLATFORM_COLOR[String(p)] ?? "var(--accent)";

/** Distinct series colours for categories that are not platforms (genres, content types). */
export const SERIES = ["#8b7bff", "#22d3ee", "#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#fb923c", "#a3e635", "#e879f9", "#2dd4bf", "#f87171", "#c4b5fd"];
export const seriesColor = (i: number) => SERIES[i % SERIES.length]!;

export const TYPE_COLOR: Record<string, string> = {
  video: "#8b7bff", short: "#22d3ee", livestream: "#f472b6", clip: "#fbbf24", post: "#34d399", reel: "#fb923c", image: "#60a5fa", vod: "#a3e635",
};
export const typeColor = (t: unknown) => TYPE_COLOR[String(t)] ?? "#8b7bff";
