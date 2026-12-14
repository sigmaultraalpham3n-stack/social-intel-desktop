import type { AdapterContext } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";

/**
 * Highlights: the moments inside a stream or video that viewers care about most, as timestamps.
 *
 * Sources (all official and free):
 *   twitch_clips      Twitch clips carry `vod_offset` (where in the VOD the clip starts) and a view count.
 *                     Overlapping clips are grouped; a group's score is the sum of its clip views.
 *   youtube_comments  Top-ranked comments (commentThreads.list, order=relevance, 1 quota unit per 100) that quote
 *                     a timestamp ("4:20 had me dying"). Mentions close together are grouped; each mention weighs
 *                     1 + √likes. YouTube's own "Most replayed" graph is not in the Data API, so it isn't used.
 * Not used: chat-activity spikes (Twitch chat needs a live connection per channel; chat replay has no official API).
 */

export type HighlightSource = "twitch_clips" | "youtube_comments";

export interface Highlight {
  rank: number;
  startS: number;
  endS: number | null;
  label: string | null;
  score: number;
  /** Clips in the group, or comments that mention the moment. */
  mentions: number;
  /** Sum of clip views (Twitch only). */
  views: number | null;
  url: string;
  /** True when the offset was estimated (Twitch live clip without a VOD offset). */
  estimated: boolean;
}

// ------------------------------------------------------------------ links
export const youtubeAt = (videoId: string, s: number) => `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.max(0, Math.floor(s))}s`;

export function twitchTime(s: number): string {
  const t = Math.max(0, Math.floor(s));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  return `${h}h${m}m${sec}s`;
}
export const twitchVodAt = (videoId: string, s: number) => `https://www.twitch.tv/videos/${encodeURIComponent(videoId)}?t=${twitchTime(s)}`;

/** "1h2m3s" / "45m10s" / "59s" (Twitch video durations) → seconds; null if unparsable. */
export function parseTwitchDuration(v: string | undefined | null): number | null {
  if (!v) return null;
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v.trim());
  if (!m || v.trim() === "") return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

// ------------------------------------------------------------------ comment timestamps
const TS = /(?<![\d:.])(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?![\d:])/g;

/** Timestamps quoted in a comment ("1:02:03", "12:34", "0:05"), in seconds, within the video's length. */
export function parseTimestamps(text: string, durationS: number | null): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(TS)) {
    const h = m[1] === undefined ? 0 : Number(m[1]);
    const min = Number(m[2]);
    const s = Number(m[3]);
    if (s >= 60 || (m[1] !== undefined && min >= 60)) continue;
    const t = h * 3600 + min * 60 + s;
    if (durationS !== null && durationS > 0 && t >= durationS) continue;
    out.push(t);
  }
  return out;
}

export interface CommentLike { text: string; likes: number | null }

const WINDOW_S = 20;
/** A comment listing many timestamps is a chapter list, not a reaction to one moment. */
const MAX_STAMPS_PER_COMMENT = 3;

function cleanLabel(text: string): string | null {
  const t = text.replace(TS, " ").replace(/\s+/g, " ").replace(/^[\s\-–—:|,.]+/, "").trim();
  if (!t) return null;
  return t.length > 100 ? `${t.slice(0, 97)}…` : t;
}

export function commentHighlights(videoId: string, comments: CommentLike[], durationS: number | null, max = 5): Highlight[] {
  const mentions: { t: number; w: number; text: string; likes: number }[] = [];
  for (const c of comments) {
    const stamps = [...new Set(parseTimestamps(c.text, durationS))];
    if (!stamps.length || stamps.length > MAX_STAMPS_PER_COMMENT) continue;
    const likes = c.likes !== null && Number.isFinite(c.likes) && c.likes > 0 ? c.likes : 0;
    for (const t of stamps) mentions.push({ t, w: 1 + Math.sqrt(likes), text: c.text, likes });
  }
  mentions.sort((a, b) => a.t - b.t);

  const groups: (typeof mentions)[] = [];
  for (const m of mentions) {
    const g = groups[groups.length - 1];
    if (g && m.t - g[0]!.t <= WINDOW_S) g.push(m);
    else groups.push([m]);
  }
  return groups
    .map((g) => {
      const score = g.reduce((s, m) => s + m.w, 0);
      const top = [...g].sort((a, b) => b.w - a.w)[0]!;
      return { g, score, top };
    })
    // One unliked comment is noise; keep moments with two mentions or one comment others liked.
    .filter(({ g, top }) => g.length >= 2 || top.likes >= 5)
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .map(({ g, score, top }, i) => {
      const startS = Math.min(...g.map((m) => m.t));
      return {
        rank: i + 1, startS, endS: Math.max(...g.map((m) => m.t)) === startS ? null : Math.max(...g.map((m) => m.t)),
        label: cleanLabel(top.text), score: Math.round(score * 10) / 10, mentions: g.length, views: null,
        url: youtubeAt(videoId, startS), estimated: false,
      };
    });
}

// ------------------------------------------------------------------ Twitch clips
export interface ClipLike {
  id: string;
  url: string;
  title: string | null;
  views: number | null;
  durationS: number | null;
  /** Seconds into the VOD (null when Twitch doesn't know). */
  vodOffset: number | null;
  videoId: string | null;
  createdAt: string | null;
}

/**
 * Groups clips that start within 30 s of each other into one moment. With `streamStartedAt`, clips without a VOD offset
 * get an estimated offset (clip created at − stream start − clip length), marked `estimated`.
 */
export function clipHighlights(clips: ClipLike[], opts: { streamStartedAt?: string | null; max?: number } = {}): Highlight[] {
  const started = opts.streamStartedAt ? Date.parse(opts.streamStartedAt) : NaN;
  const placed = clips.flatMap((c) => {
    if (c.vodOffset !== null && c.vodOffset >= 0) return [{ c, t: c.vodOffset, estimated: false }];
    const created = c.createdAt ? Date.parse(c.createdAt) : NaN;
    if (Number.isFinite(started) && Number.isFinite(created)) {
      const t = Math.round((created - started) / 1000 - (c.durationS ?? 30));
      if (t >= 0) return [{ c, t, estimated: true }];
    }
    return [];
  });
  placed.sort((a, b) => a.t - b.t);
  const groups: (typeof placed)[] = [];
  for (const p of placed) {
    const g = groups[groups.length - 1];
    if (g && p.t - g[0]!.t <= 30) g.push(p);
    else groups.push([p]);
  }
  return groups
    .map((g) => ({ g, views: g.reduce((s, p) => s + (p.c.views ?? 0), 0) }))
    .sort((a, b) => b.views - a.views || b.g.length - a.g.length)
    .slice(0, opts.max ?? 5)
    .map(({ g, views }, i) => {
      const top = [...g].sort((a, b) => (b.c.views ?? 0) - (a.c.views ?? 0))[0]!;
      const startS = Math.min(...g.map((p) => p.t));
      const endS = Math.max(...g.map((p) => p.t + (p.c.durationS ?? 0)));
      const estimated = g.every((p) => p.estimated);
      const vod = g.find((p) => !p.estimated && p.c.videoId)?.c.videoId;
      return {
        rank: i + 1, startS, endS: endS > startS ? endS : null, label: top.c.title, score: views, mentions: g.length,
        views, url: vod ? twitchVodAt(vod, startS) : top.c.url, estimated,
      };
    });
}

// ------------------------------------------------------------------ YouTube comments fetch
interface CommentThreads {
  items?: { snippet?: { topLevelComment?: { snippet?: { textOriginal?: string; textDisplay?: string; likeCount?: number } } } }[];
}

/**
 * Top 100 comments by relevance (1 quota unit). Returns null when comments are turned off for the video.
 * Comment text is only used to compute timestamps here; the label kept is one short excerpt.
 */
export async function fetchTopComments(videoId: string, ctx: AdapterContext): Promise<CommentLike[] | null> {
  const key = await ctx.secret("YOUTUBE_API_KEY");
  if (!key) throw new AdapterError("YouTube API key is not configured", "auth", false);
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) throw new AdapterError(`Invalid video id ${videoId}`, "not_available", false);
  const url = `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId=${videoId}&order=relevance&maxResults=100&textFormat=plainText&key=${encodeURIComponent(key)}`;
  // Plain fetch (not requestJson): the error body says whether comments are off or the quota is used up, both HTTP 403.
  let res: Response;
  try {
    res = await ctx.fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    throw new AdapterError("Network error calling www.googleapis.com", "network", true, undefined, { cause: err });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    if (res.status === 404 || (res.status === 403 && /commentsDisabled/.test(body))) return null;
    if (/quotaExceeded|dailyLimitExceeded|rateLimitExceeded/.test(body)) throw new AdapterError("YouTube quota used up for today", "rate_limited", false);
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new AdapterError(`YouTube rejected the request (HTTP ${res.status})`, "auth", false);
    throw new AdapterError(`YouTube error HTTP ${res.status}`, "upstream", res.status >= 500);
  }
  let data: CommentThreads;
  try {
    data = (await res.json()) as CommentThreads;
  } catch (err) {
    throw new AdapterError("Response was not valid JSON", "invalid_response", false, undefined, { cause: err });
  }
  return (data.items ?? []).flatMap((i) => {
    const sn = i.snippet?.topLevelComment?.snippet;
    const text = sn?.textOriginal ?? sn?.textDisplay;
    return text ? [{ text, likes: typeof sn?.likeCount === "number" ? sn.likeCount : null }] : [];
  });
}
