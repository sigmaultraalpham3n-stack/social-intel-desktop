import type { AdapterContext } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson } from "../sdk/http";

/**
 * Cheap YouTube discovery (no search.list, which costs 100 units per call):
 *  - Channel upload feeds: https://www.youtube.com/feeds/videos.xml?channel_id=UC… is YouTube's own public RSS/Atom feed
 *    of a channel's latest 15 uploads. Free, no API key, no quota. Only the video ids and publish times are read from it;
 *    stats come from videos.list (1 unit per 50 videos), the same as every other YouTube item.
 *  - Featured channels: channelSections.list (1 unit) lists the channels a channel features, which grows the pool of
 *    channels whose feeds are read.
 */

export const FEED_URL = "https://www.youtube.com/feeds/videos.xml?channel_id=";
const API = "https://www.googleapis.com/youtube/v3";
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export interface FeedEntry { videoId: string; publishedAt: string | null }
export interface ChannelFeed { channelId: string; entries: FeedEntry[] }

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/** Reads video ids and publish times from a channel's Atom feed. Malformed entries are skipped, never guessed. */
export function parseYoutubeFeed(xml: string, channelId: string): ChannelFeed {
  const entries: FeedEntry[] = [];
  for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const body = m[1] ?? "";
    const id = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(body)?.[1]?.trim();
    if (!id || !VIDEO_ID.test(id)) continue;
    const published = /<published>([^<]+)<\/published>/.exec(body)?.[1]?.trim();
    const t = published ? Date.parse(decode(published)) : NaN;
    entries.push({ videoId: id, publishedAt: Number.isFinite(t) ? new Date(t).toISOString() : null });
  }
  return { channelId, entries };
}

/** Fetches one channel feed. Returns null when YouTube has no feed for it (deleted / terminated channel). */
export async function fetchChannelFeed(channelId: string, ctx: AdapterContext, timeoutMs = 10_000): Promise<ChannelFeed | null> {
  if (!CHANNEL_ID.test(channelId)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await ctx.fetch(FEED_URL + channelId, { signal: controller.signal, headers: { accept: "application/atom+xml, application/xml" } });
    if (res.status === 404) return null;
    if (!res.ok) throw new AdapterError(`Feed answered ${res.status}`, res.status === 429 ? "rate_limited" : "upstream", true);
    return parseYoutubeFeed(await res.text(), channelId);
  } catch (err) {
    if (err instanceof AdapterError) throw err;
    throw new AdapterError("Network error reading a channel feed", "network", true, undefined, { cause: err });
  } finally {
    clearTimeout(timer);
  }
}

/** Runs `fn` over `list` with at most `limit` calls in flight. Results keep the input order; failures become null. */
export async function mapLimited<T, R>(list: T[], limit: number, fn: (x: T) => Promise<R>): Promise<(R | null)[]> {
  const out: (R | null)[] = new Array(list.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < list.length) {
      const i = next++;
      try { out[i] = await fn(list[i]!); } catch { out[i] = null; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, list.length) }, worker));
  return out;
}

/** Video ids published within `hours` of `now`, newest first, without duplicates. */
export function recentVideoIds(feeds: (ChannelFeed | null)[], now: Date, hours: number): { id: string; channelId: string }[] {
  const since = now.getTime() - hours * 3600_000;
  const seen = new Set<string>();
  const out: { id: string; channelId: string; t: number }[] = [];
  for (const f of feeds) {
    if (!f) continue;
    for (const e of f.entries) {
      const t = e.publishedAt ? Date.parse(e.publishedAt) : NaN;
      if (!Number.isFinite(t) || t < since || seen.has(e.videoId)) continue;
      seen.add(e.videoId);
      out.push({ id: e.videoId, channelId: f.channelId, t });
    }
  }
  return out.sort((a, b) => b.t - a.t).map(({ id, channelId }) => ({ id, channelId }));
}

/** Newest upload time in a feed, or null when the feed is empty. */
export function latestUpload(feed: ChannelFeed): string | null {
  let best = NaN;
  for (const e of feed.entries) {
    const t = e.publishedAt ? Date.parse(e.publishedAt) : NaN;
    if (Number.isFinite(t) && !(t <= best)) best = t;
  }
  return Number.isFinite(best) ? new Date(best).toISOString() : null;
}

/** Channels a channel features on its page (channelSections.list, 1 quota unit). */
export async function fetchFeaturedChannels(channelId: string, ctx: AdapterContext): Promise<string[]> {
  const key = await ctx.secret("YOUTUBE_API_KEY");
  if (!key) throw new AdapterError("YouTube API key is not configured", "auth", false);
  if (!CHANNEL_ID.test(channelId)) return [];
  const url = `${API}/channelSections?part=snippet,contentDetails&channelId=${channelId}&key=${encodeURIComponent(key)}`;
  const { data } = await requestJson<{ items?: { snippet?: { type?: string }; contentDetails?: { channels?: string[] } }[] }>(url, {}, { fetch: ctx.fetch, maxRetries: 1 });
  const out = new Set<string>();
  for (const s of data.items ?? []) {
    if (s.snippet?.type?.toLowerCase() !== "multiplechannels") continue;
    for (const c of s.contentDetails?.channels ?? []) if (CHANNEL_ID.test(c) && c !== channelId) out.add(c);
  }
  return [...out];
}
