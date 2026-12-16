/**
 * Community links shown on the sign-in screen (and the Discord card in the app): Discord plus optional TikTok,
 * YouTube and Instagram pages the owner sets in Settings. Kept here (no zod) so the sign-in screen stays light.
 * The database (migration 20261216000020) checks the same shapes.
 */
export type SocialPlatform = "discord" | "tiktok" | "youtube" | "instagram";
export interface SocialDef { id: SocialPlatform; label: string; color: string; re: RegExp; example: string }

export const SOCIALS: SocialDef[] = [
  { id: "discord", label: "Discord", color: "#5865F2", re: /^https:\/\/(discord\.gg|(www\.)?discord\.com\/invite)\/[A-Za-z0-9-]{2,40}$/, example: "https://discord.gg/AbC123" },
  { id: "tiktok", label: "TikTok", color: "#fe2c55", re: /^https:\/\/(www\.)?tiktok\.com\/@[A-Za-z0-9._]{2,24}$/, example: "https://www.tiktok.com/@trendscope" },
  { id: "youtube", label: "YouTube", color: "#ff0000", re: /^https:\/\/(www\.)?youtube\.com\/(@[A-Za-z0-9._-]{3,30}|channel\/UC[A-Za-z0-9_-]{22})$/, example: "https://www.youtube.com/@trendscope" },
  { id: "instagram", label: "Instagram", color: "#e1306c", re: /^https:\/\/(www\.)?instagram\.com\/[A-Za-z0-9._]{1,30}$/, example: "https://www.instagram.com/trendscope" },
];
export const SOCIAL_BY_ID: ReadonlyMap<SocialPlatform, SocialDef> = new Map(SOCIALS.map((s) => [s.id, s]));

/**
 * Accepts what people paste ("tiktok.com/@name?lang=en", "http://youtube.com/@name/") and returns the clean https link,
 * "" for empty (clears it), or null when it isn't a link to that platform.
 */
export function normalizeSocial(platform: SocialPlatform, raw: string): string | null {
  let v = raw.trim().replace(/[?#].*$/, "").replace(/\/+$/, "");
  if (v === "") return "";
  if (!/^https?:\/\//i.test(v)) v = `https://${v}`;
  v = v.replace(/^http:\/\//i, "https://").replace(/^https:\/\/([^/]+)/, (_m, host: string) => `https://${host.toLowerCase()}`);
  if (platform === "tiktok" || platform === "youtube" || platform === "instagram") v = v.replace(/^https:\/\/m\./, "https://www.");
  return SOCIAL_BY_ID.get(platform)!.re.test(v) ? v : null;
}
