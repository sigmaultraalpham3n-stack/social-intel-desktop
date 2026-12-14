export const PLATFORM_IDS = [
  "youtube",
  "twitch",
  "x",
  "threads",
  "instagram",
  "facebook",
  "pinterest",
  "tiktok",
  "reddit",
  "kick",
] as const;
export type PlatformId = (typeof PLATFORM_IDS)[number];

export const CONTENT_TYPES = [
  "video",
  "post",
  "reel",
  "short",
  "image",
  "hashtag",
  "sound",
  "audio",
  "comment",
  "discussion",
  "livestream",
  "vod",
  "clip",
] as const;
export type ContentType = (typeof CONTENT_TYPES)[number];
