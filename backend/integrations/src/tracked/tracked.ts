import type { AccountRef } from "@sid/shared";
import type { AdapterContext, NormalizedBatch, NormalizedCreator, NormalizedItem } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { fetchYoutubeChannel, type OwnChannelSnapshot } from "../own/youtube-own";
import { TwitchAdapter } from "../twitch/adapter";
import { clipHighlights, parseTwitchDuration, type ClipLike, type Highlight } from "../highlights/highlights";

/**
 * Tracked accounts: any public YouTube channel or Twitch channel the owner adds by handle, URL or id.
 * Tracked accounts are NOT put through the US / English focus filter: you asked for them by name.
 *
 * Cost per account per run: YouTube 3 quota units (channels, playlistItems, videos). Twitch 4 Helix calls
 * (users, streams, videos, clips). Both free.
 */

export interface TrackedProfile {
  externalId: string;
  handle: string | null;
  displayName: string | null;
  profileUrl: string;
  avatarUrl: string | null;
  followers: number | null;
  totalViews: number | null;
  videoCount: number | null;
}

export interface TrackedSnapshot {
  profile: TrackedProfile;
  batch: NormalizedBatch;
  /** Highlights computed during collection, keyed by item external id (Twitch clips → VOD / live stream). */
  highlights: Map<string, Highlight[]>;
  /** Whether the account is live right now. */
  live: boolean;
}

const emptyMetrics = { views: null, likes: null, comments: null, shares: null, saves: null, liveViewers: null };

// ------------------------------------------------------------------ YouTube
export function youtubeTrackedSnapshot(ch: OwnChannelSnapshot, observedAt: string): TrackedSnapshot {
  const handle = ch.handle ? (ch.handle.startsWith("@") ? ch.handle : `@${ch.handle}`) : null;
  const profile: TrackedProfile = {
    externalId: ch.channelId, handle, displayName: ch.title,
    profileUrl: handle ? `https://www.youtube.com/${handle}` : `https://www.youtube.com/channel/${ch.channelId}`,
    avatarUrl: ch.thumbnailUrl, followers: ch.subscribers, totalViews: ch.views, videoCount: ch.videoCount,
  };
  const creator: NormalizedCreator = {
    externalId: ch.channelId, handle, displayName: ch.title, profileUrl: profile.profileUrl, avatarUrl: ch.thumbnailUrl,
    // Stats are written once by the tracked collector (creator_observations), not again by the batch store.
    followers: null, totalViews: null, videoCount: null,
  };
  const items: NormalizedItem[] = ch.videos.map((v) => ({
    externalId: v.id, contentType: v.contentType, url: v.url, title: v.title, description: null, thumbnailUrl: v.thumbnailUrl,
    creatorExternalId: ch.channelId, publishedAt: v.publishedAt, durationS: v.durationS, language: null, region: null, hashtags: [],
    metrics: { ...emptyMetrics, views: v.views, likes: v.likes, comments: v.comments }, rankPosition: null, categoryHint: null,
  }));
  return {
    profile,
    batch: { platform: "youtube", provider: "youtube", endpoint: "tracked:channel", observedAt, items, creators: [creator] },
    highlights: new Map(),
    live: ch.videos.some((v) => v.contentType === "livestream"),
  };
}

export async function fetchTrackedYoutube(ref: Extract<AccountRef, { platform: "youtube" }>, ctx: AdapterContext, maxVideos = 15): Promise<TrackedSnapshot> {
  const ch = await fetchYoutubeChannel({ by: ref.by, value: ref.value }, ctx, maxVideos);
  return youtubeTrackedSnapshot(ch, ctx.now().toISOString());
}

// ------------------------------------------------------------------ Twitch
export interface TwUser { id: string; login: string; display_name?: string; profile_image_url?: string }
export interface TwLiveStream { id: string; title?: string; started_at?: string; viewer_count?: number; language?: string; thumbnail_url?: string; game_name?: string }
export interface TwVideo {
  id: string; stream_id?: string | null; title?: string; created_at?: string; published_at?: string; url?: string;
  thumbnail_url?: string; view_count?: number; language?: string; duration?: string;
}
export interface TwTrackedClip {
  id: string; url: string; title?: string; view_count?: number; created_at?: string; duration?: number;
  video_id?: string; vod_offset?: number | null; thumbnail_url?: string; language?: string;
}
export interface TwitchTrackedRaw { user: TwUser; stream: TwLiveStream | null; videos: TwVideo[]; clips: TwTrackedClip[] }

const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const thumb = (url: string | undefined) => (url ? url.replace("%{width}", "640").replace("%{height}", "360").replace("{width}", "640").replace("{height}", "360") : null);
const toClip = (c: TwTrackedClip): ClipLike => ({
  id: c.id, url: c.url, title: c.title ?? null, views: n(c.view_count), durationS: n(c.duration), vodOffset: n(c.vod_offset),
  videoId: c.video_id ? c.video_id : null, createdAt: c.created_at ?? null,
});

export function twitchTrackedSnapshot(raw: TwitchTrackedRaw, observedAt: string): TrackedSnapshot {
  const u = raw.user;
  const profileUrl = `https://www.twitch.tv/${u.login}`;
  const profile: TrackedProfile = {
    externalId: u.id, handle: u.login, displayName: u.display_name ?? u.login, profileUrl, avatarUrl: u.profile_image_url ?? null,
    followers: null, totalViews: null, videoCount: null, // follower counts need a broadcaster sign-in
  };
  const creator: NormalizedCreator = {
    externalId: u.id, handle: u.login, displayName: profile.displayName, profileUrl, avatarUrl: profile.avatarUrl,
    followers: null, totalViews: null, videoCount: null,
  };
  const base = { creatorExternalId: u.id, description: null, region: null, hashtags: [] as string[], rankPosition: null, categoryHint: null };
  const items: NormalizedItem[] = [];
  const highlights = new Map<string, Highlight[]>();
  const clips = raw.clips.filter((c) => c.id && c.url);

  if (raw.stream?.id) {
    const s = raw.stream;
    items.push({
      ...base, externalId: s.id, contentType: "livestream", url: profileUrl, title: s.title ?? null, thumbnailUrl: thumb(s.thumbnail_url),
      publishedAt: s.started_at ?? null, durationS: null, language: s.language ?? null, categoryHint: s.game_name ?? null,
      metrics: { ...emptyMetrics, liveViewers: n(s.viewer_count) },
    });
    const liveVod = raw.videos.find((v) => v.stream_id === s.id)?.id;
    const started = s.started_at ? Date.parse(s.started_at) : NaN;
    const liveClips = clips.filter((c) => (liveVod && c.video_id === liveVod) || (Number.isFinite(started) && c.created_at && Date.parse(c.created_at) >= started));
    const h = clipHighlights(liveClips.map(toClip), { streamStartedAt: s.started_at ?? null });
    if (h.length) highlights.set(s.id, h);
  }
  for (const v of raw.videos) {
    if (!v.id) continue;
    items.push({
      ...base, externalId: v.id, contentType: "vod", url: v.url ?? `https://www.twitch.tv/videos/${v.id}`, title: v.title ?? null,
      thumbnailUrl: thumb(v.thumbnail_url), publishedAt: v.created_at ?? v.published_at ?? null, durationS: parseTwitchDuration(v.duration),
      language: v.language ?? null, metrics: { ...emptyMetrics, views: n(v.view_count) },
    });
    // The VOD of a stream that is still live is covered by the live stream's highlights.
    if (raw.stream && v.stream_id === raw.stream.id) continue;
    const h = clipHighlights(clips.filter((c) => c.video_id === v.id).map(toClip));
    if (h.length) highlights.set(v.id, h);
  }
  for (const c of clips) {
    items.push({
      ...base, externalId: c.id, contentType: "clip", url: c.url, title: c.title ?? null, thumbnailUrl: c.thumbnail_url ?? null,
      publishedAt: c.created_at ?? null, durationS: n(c.duration) === null ? null : Math.round(c.duration!), language: c.language ?? null,
      metrics: { ...emptyMetrics, views: n(c.view_count) },
    });
  }
  return { profile, batch: { platform: "twitch", provider: "twitch", endpoint: "tracked:channel", observedAt, items, creators: [creator] }, highlights, live: Boolean(raw.stream?.id) };
}

export async function fetchTrackedTwitch(ref: Extract<AccountRef, { platform: "twitch" }>, twitch: TwitchAdapter, ctx: AdapterContext): Promise<TrackedSnapshot> {
  const p = (o: Record<string, string>) => new URLSearchParams(o);
  const user = (await twitch.helixGet<TwUser>(ctx, "/users", p({ login: ref.value }))).data?.[0];
  if (!user?.id) throw new AdapterError(`No Twitch channel found for ${ref.value}`, "not_available", false);
  const [streams, videos, clips] = await Promise.all([
    twitch.helixGet<TwLiveStream>(ctx, "/streams", p({ user_id: user.id, type: "live" })),
    twitch.helixGet<TwVideo>(ctx, "/videos", p({ user_id: user.id, type: "archive", first: "10" })),
    twitch.helixGet<TwTrackedClip>(ctx, "/clips", p({ broadcaster_id: user.id, first: "50", started_at: new Date(ctx.now().getTime() - 7 * 86400_000).toISOString() })),
  ]);
  return twitchTrackedSnapshot(
    { user, stream: streams.data?.[0] ?? null, videos: videos.data ?? [], clips: clips.data ?? [] },
    ctx.now().toISOString(),
  );
}
