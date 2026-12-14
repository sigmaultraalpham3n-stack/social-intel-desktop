import type { AdapterContext } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson } from "../sdk/http";
import { metric, parseIsoDuration, YOUTUBE_SHORT_MAX_SECONDS } from "../youtube/adapter";

/**
 * Own YouTube channel via public data (API key): channel totals plus the latest uploads.
 * Costs ~3 quota units per run. Watch time / audience need Google sign-in (YouTube Analytics API), not done here.
 */
const API = "https://www.googleapis.com/youtube/v3";

export interface OwnChannelSnapshot {
  channelId: string;
  handle: string | null;
  title: string | null;
  thumbnailUrl: string | null;
  subscribers: number | null; // null when the channel hides its subscriber count
  views: number | null;
  videoCount: number | null;
  videos: OwnVideo[];
}
export interface OwnVideo {
  id: string;
  title: string | null;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  durationS: number | null;
  contentType: "video" | "short" | "livestream";
  url: string;
  views: number | null;
  likes: number | null;
  comments: number | null;
}

interface Channel {
  id: string;
  snippet?: { title?: string; customUrl?: string; thumbnails?: Record<string, { url: string }> };
  statistics?: { viewCount?: string; subscriberCount?: string; hiddenSubscriberCount?: boolean; videoCount?: string };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
}
interface Video {
  id: string;
  snippet?: { title?: string; publishedAt?: string; liveBroadcastContent?: string; thumbnails?: Record<string, { url: string }> };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  contentDetails?: { duration?: string };
}

const thumb = (t?: Record<string, { url: string }>) => (t ? (t["high"] ?? t["medium"] ?? t["default"])?.url ?? null : null);

export function normalizeHandle(h: string): string {
  const t = h.trim();
  if (!/^@?[A-Za-z0-9._-]{3,100}$/.test(t)) throw new AdapterError(`Invalid YouTube handle ${h}`, "not_available", false);
  return t.startsWith("@") ? t : `@${t}`;
}

export function toOwnVideo(v: Video): OwnVideo | null {
  if (!v.id || !v.snippet) return null;
  const duration = parseIsoDuration(v.contentDetails?.duration);
  const contentType = v.snippet.liveBroadcastContent === "live" ? "livestream" : duration !== null && duration > 0 && duration <= YOUTUBE_SHORT_MAX_SECONDS ? "short" : "video";
  return {
    id: v.id,
    title: v.snippet.title ?? null,
    publishedAt: v.snippet.publishedAt ?? null,
    thumbnailUrl: thumb(v.snippet.thumbnails),
    durationS: duration,
    contentType,
    url: contentType === "short" ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
    views: metric(v.statistics?.viewCount),
    likes: metric(v.statistics?.likeCount),
    comments: metric(v.statistics?.commentCount),
  };
}

export async function fetchOwnYoutube(handle: string, ctx: AdapterContext, maxVideos = 50): Promise<OwnChannelSnapshot> {
  return fetchYoutubeChannel({ by: "handle", value: normalizeHandle(handle) }, ctx, maxVideos);
}

/**
 * Public channel stats plus the latest uploads, by handle ("@name") or channel id ("UC…"). ~3 quota units.
 * Used for your own channel (Performance) and for accounts you track.
 */
export async function fetchYoutubeChannel(ref: { by: "handle" | "id"; value: string }, ctx: AdapterContext, maxVideos = 50): Promise<OwnChannelSnapshot> {
  const key = await ctx.secret("YOUTUBE_API_KEY");
  if (!key) throw new AdapterError("YouTube API key is not configured", "auth", false);
  const h = ref.by === "handle" ? normalizeHandle(ref.value) : ref.value;
  const opts = { fetch: ctx.fetch };
  const lookup = ref.by === "handle" ? `forHandle=${encodeURIComponent(h)}` : `id=${encodeURIComponent(h)}`;
  const ch = (await requestJson<{ items?: Channel[] }>(
    `${API}/channels?part=snippet,statistics,contentDetails&${lookup}&key=${encodeURIComponent(key)}`, {}, opts)).data.items?.[0];
  if (!ch) throw new AdapterError(`No YouTube channel found for ${h}`, "not_available", false);
  const uploads = ch.contentDetails?.relatedPlaylists?.uploads;
  let videos: OwnVideo[] = [];
  if (uploads) {
    const pl = (await requestJson<{ items?: { contentDetails?: { videoId?: string } }[] }>(
      `${API}/playlistItems?part=contentDetails&maxResults=${Math.min(50, maxVideos)}&playlistId=${encodeURIComponent(uploads)}&key=${encodeURIComponent(key)}`, {}, opts)).data;
    const ids = (pl.items ?? []).map((i) => i.contentDetails?.videoId).filter((x): x is string => Boolean(x));
    if (ids.length) {
      const vs = (await requestJson<{ items?: Video[] }>(
        `${API}/videos?part=snippet,statistics,contentDetails&id=${ids.join(",")}&key=${encodeURIComponent(key)}`, {}, opts)).data;
      videos = (vs.items ?? []).map(toOwnVideo).filter((x): x is OwnVideo => x !== null);
    }
  }
  return {
    channelId: ch.id,
    handle: ch.snippet?.customUrl ?? (ref.by === "handle" ? h : null),
    title: ch.snippet?.title ?? null,
    thumbnailUrl: thumb(ch.snippet?.thumbnails),
    subscribers: ch.statistics?.hiddenSubscriberCount ? null : metric(ch.statistics?.subscriberCount),
    views: metric(ch.statistics?.viewCount),
    videoCount: metric(ch.statistics?.videoCount),
    videos,
  };
}
