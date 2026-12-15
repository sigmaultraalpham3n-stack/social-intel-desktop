import type { CapabilityReport } from "@sid/types";
import type { AdapterContext, CollectJob, CostEstimate, NormalizedBatch, NormalizedCreator, NormalizedItem, PlatformAdapter } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson, type HttpOptions } from "../sdk/http";
import { TokenBucket } from "../sdk/rate-limiter";
import { focusOn, northAmericaFocus, tagLooksEnglish } from "../focus/language";

/**
 * YouTube Data API v3 adapter (official, free: 10,000 units/day).
 * Job kinds:
 *   charts     videos.list chart=mostPopular  params: regionCode, videoCategoryId?, maxResults?, pages? (1 unit per page of 50, up to 4 pages = 200)
 *   videos     videos.list id=…               params: ids (up to 50)                            (1 unit)
 *   categories videoCategories.list           params: regionCode                               (1 unit)
 * Never search.list (100 units per call).
 * With params.focus = "na-en" a charts/videos job also reads the creators' channel country (channels.list, +1 unit per 50
 * channels; countries already known are passed in params.knownCountries as "UC…=US" / "UC…=" and not looked up again) and keeps
 * only English-language items from channels based in the US or Canada; when a channel doesn't say where it is, the video
 * needs an English language code or English words in its title or description (see focus/language.ts).
 * Policy notes: statistics of channels we don't own are kept at most 30 days (retention_class youtube_30d);
 * shares and dislikes are not provided by the API and stay null.
 */

const API = "https://www.googleapis.com/youtube/v3";
export const YOUTUBE_SHORT_MAX_SECONDS = 180;

export interface YtVideo {
  id: string;
  snippet?: {
    publishedAt?: string;
    channelId?: string;
    channelTitle?: string;
    title?: string;
    description?: string;
    categoryId?: string;
    defaultAudioLanguage?: string;
    defaultLanguage?: string;
    liveBroadcastContent?: "none" | "live" | "upcoming";
    thumbnails?: Record<string, { url: string; width?: number; height?: number }>;
  };
  statistics?: { viewCount?: string; likeCount?: string; commentCount?: string };
  contentDetails?: { duration?: string };
  liveStreamingDetails?: { concurrentViewers?: string };
}
export interface YtVideoListResponse { items?: YtVideo[] }
export interface YtCategoryListResponse { items?: { id: string; snippet?: { title?: string; assignable?: boolean } }[] }

export type YoutubeRaw =
  | { kind: "charts" | "videos"; data: YtVideoListResponse; /** channel id → country (null = not set); only with focus */ channelCountries?: Record<string, string | null> }
  | { kind: "categories"; data: YtCategoryListResponse };

/** ISO-8601 duration (PT#H#M#S) to seconds; null if absent or unparsable. */
export function parseIsoDuration(value: string | undefined): number | null {
  if (!value) return null;
  const m = /^P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(value);
  if (!m) return null;
  const [, d, h, min, s] = m.map((x) => (x ? Number(x) : 0)) as number[];
  return (d ?? 0) * 86400 + (h ?? 0) * 3600 + (min ?? 0) * 60 + (s ?? 0);
}

/** Parses a numeric string the API returned; missing/hidden metrics become null (never 0). */
export function metric(value: string | undefined): number | null {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function extractHashtags(...texts: (string | undefined)[]): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const m of (t ?? "").matchAll(/#([\p{L}\p{N}_]{2,100})/gu)) out.add(m[1]!.toLowerCase());
  return [...out];
}

function bestThumbnail(t: NonNullable<YtVideo["snippet"]>["thumbnails"]): string | null {
  if (!t) return null;
  return (t["maxres"] ?? t["high"] ?? t["medium"] ?? t["default"])?.url ?? null;
}

/** Pages of 50 read from a chart (1-4; YouTube charts stop at 200 videos). */
export function chartPages(job: CollectJob): number {
  const n = Math.floor(Number(job.params["pages"] ?? 1));
  return Number.isFinite(n) ? Math.min(4, Math.max(1, n)) : 1;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;

/** params.ids for a videos job: valid ids only, at most 50. */
export function videoIds(job: CollectJob): string[] {
  const raw = job.params["ids"];
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(",") : [];
  return [...new Set(list.map((x) => x.trim()).filter((x) => VIDEO_ID.test(x)))].slice(0, 50);
}

/** params.knownCountries ("UC…=US", "UC…=" for a channel that doesn't say) as a lookup table. */
export function knownCountries(job: CollectJob): Record<string, string | null> {
  const raw = job.params["knownCountries"];
  const out: Record<string, string | null> = {};
  if (!Array.isArray(raw)) return out;
  for (const entry of raw) {
    const [id, cc] = entry.split("=");
    if (!id || !CHANNEL_ID.test(id)) continue;
    out[id] = cc && /^[A-Za-z]{2}$/.test(cc) ? cc.toUpperCase() : null;
  }
  return out;
}

export class YoutubeAdapter implements PlatformAdapter<YoutubeRaw> {
  readonly platform = "youtube" as const;
  // Stay well under Google's per-100-second limits.
  private readonly limiter = new TokenBucket(5, 2);

  async capabilities(ctx: AdapterContext): Promise<CapabilityReport> {
    const key = await ctx.secret("YOUTUBE_API_KEY");
    const status = key ? "available" : "unavailable";
    const note = key ? undefined : "YOUTUBE_API_KEY not set";
    return {
      platform: "youtube",
      checkedAt: ctx.now().toISOString(),
      capabilities: {
        "discover.videos": { status, ...(note ? { note } : {}) },
        "discover.shorts": { status, note: "Shorts identified by duration ≤ 3 min (heuristic)" },
        "discover.livestreams": { status },
        "metric.views": { status },
        "metric.likes": { status, note: "Hidden by some channels" },
        "metric.comments": { status, note: "Null when comments are disabled" },
        "metric.shares": { status: "unavailable", note: "Not provided by the YouTube Data API" },
      },
    };
  }

  estimateCost(job: CollectJob): CostEstimate {
    if (job.kind === "categories") return { provider: "youtube", endpoint: "videoCategories.list", units: 1, usd: 0 };
    if (job.kind === "videos") return { provider: "youtube", endpoint: "videos.list:ids", units: focusOn(job) ? 2 : 1, usd: 0 };
    const pages = chartPages(job);
    return { provider: "youtube", endpoint: "videos.list:mostPopular", units: focusOn(job) ? pages * 2 : pages, usd: 0 };
  }

  async collect(job: CollectJob, ctx: AdapterContext): Promise<YoutubeRaw> {
    const key = await ctx.secret("YOUTUBE_API_KEY");
    if (!key) throw new AdapterError("YouTube API key is not configured", "auth", false);
    const region = String(job.params["regionCode"] ?? "US");
    if (!/^[A-Z]{2}$/.test(region)) throw new AdapterError(`Invalid regionCode ${region}`, "not_available", false);
    const opts = { fetch: ctx.fetch, limiter: this.limiter };

    if (job.kind === "categories") {
      const url = `${API}/videoCategories?part=snippet&regionCode=${region}&key=${encodeURIComponent(key)}`;
      return { kind: "categories", data: (await requestJson<YtCategoryListResponse>(url, {}, opts)).data };
    }
    if (job.kind === "videos") {
      const ids = videoIds(job);
      if (!ids.length) return { kind: "videos", data: { items: [] }, ...(focusOn(job) ? { channelCountries: {} } : {}) };
      const params = new URLSearchParams({ part: "snippet,statistics,contentDetails,liveStreamingDetails", id: ids.join(","), maxResults: "50", key });
      const data = (await requestJson<YtVideoListResponse>(`${API}/videos?${params}`, {}, opts)).data;
      if (!focusOn(job)) return { kind: "videos", data };
      return { kind: "videos", data, channelCountries: await this.countries(data, job, key, opts) };
    }
    if (job.kind !== "charts") throw new AdapterError(`Unknown YouTube job kind ${job.kind}`, "not_available", false);
    const params = new URLSearchParams({
      part: "snippet,statistics,contentDetails,liveStreamingDetails",
      chart: "mostPopular",
      regionCode: region,
      maxResults: String(Math.min(50, Number(job.params["maxResults"] ?? 50))),
    });
    const cat = job.params["videoCategoryId"];
    if (cat !== undefined && cat !== "") params.set("videoCategoryId", String(cat));
    params.set("key", key);
    // A chart holds up to 200 videos; read it page by page (1 unit each) until it ends.
    const data: YtVideoListResponse = { items: [] };
    let pageToken: string | undefined;
    for (let page = 0; page < chartPages(job); page++) {
      if (pageToken) params.set("pageToken", pageToken);
      const res = (await requestJson<YtVideoListResponse & { nextPageToken?: string }>(`${API}/videos?${params}`, {}, opts)).data;
      data.items!.push(...(res.items ?? []));
      pageToken = res.nextPageToken;
      if (!pageToken) break;
    }
    if (!focusOn(job)) return { kind: "charts", data };
    return { kind: "charts", data, channelCountries: await this.countries(data, job, key, opts) };
  }

  /** Channel country for every channel in the response: known ones from params.knownCountries, the rest from channels.list. */
  private async countries(data: YtVideoListResponse, job: CollectJob, key: string, opts: HttpOptions): Promise<Record<string, string | null>> {
    const out = knownCountries(job);
    const ids = [...new Set((data.items ?? []).map((v) => v.snippet?.channelId).filter((x): x is string => Boolean(x)))].filter((id) => !(id in out));
    for (let i = 0; i < ids.length; i += 50) {
      const url = `${API}/channels?part=snippet&maxResults=50&id=${ids.slice(i, i + 50).join(",")}&key=${encodeURIComponent(key)}`;
      const ch = (await requestJson<{ items?: { id: string; snippet?: { country?: string } }[] }>(url, {}, opts)).data;
      for (const c of ch.items ?? []) if (c.id) out[c.id] = c.snippet?.country ?? null;
    }
    return out;
  }

  normalize(raw: YoutubeRaw, job: CollectJob, observedAt: string): NormalizedBatch {
    const base = { platform: "youtube" as const, provider: "youtube", observedAt };
    if (raw.kind === "categories") return { ...base, endpoint: "videoCategories.list", items: [], creators: [] };
    const fromIds = raw.kind === "videos";
    if (!raw.data || !Array.isArray(raw.data.items)) throw new Error("videos.list response has no items array");

    const region = fromIds ? null : String(job.params["regionCode"] ?? "US");
    const focus = focusOn(job);
    const creators = new Map<string, NormalizedCreator>();
    const items: NormalizedItem[] = [];
    let filteredOut = 0;
    raw.data.items.forEach((v, index) => {
      if (!v.id || !v.snippet) return; // malformed entry: skip rather than guess
      const sn = v.snippet;
      if (focus) {
        const verdict = northAmericaFocus({
          languages: [sn.defaultAudioLanguage, sn.defaultLanguage],
          title: sn.title,
          description: sn.description,
          country: sn.channelId ? raw.channelCountries?.[sn.channelId] : null,
          strict: true,
        });
        if (!verdict.keep) { filteredOut++; return; }
      }
      const duration = parseIsoDuration(v.contentDetails?.duration);
      const live = sn.liveBroadcastContent === "live";
      const contentType = live ? "livestream" : duration !== null && duration > 0 && duration <= YOUTUBE_SHORT_MAX_SECONDS ? "short" : "video";
      if (sn.channelId && !creators.has(sn.channelId)) {
        creators.set(sn.channelId, {
          externalId: sn.channelId,
          handle: null,
          displayName: sn.channelTitle ?? null,
          profileUrl: `https://www.youtube.com/channel/${sn.channelId}`,
          avatarUrl: null,
          followers: null,
          totalViews: null,
          videoCount: null,
        });
      }
      items.push({
        externalId: v.id,
        contentType,
        url: contentType === "short" ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`,
        title: sn.title ?? null,
        // Shorter descriptions for videos found through channel feeds: there are many more of them (storage).
        description: sn.description ? sn.description.slice(0, fromIds ? 500 : 2000) : null,
        thumbnailUrl: bestThumbnail(sn.thumbnails),
        creatorExternalId: sn.channelId ?? null,
        publishedAt: sn.publishedAt ?? null,
        durationS: duration,
        language: sn.defaultAudioLanguage ?? sn.defaultLanguage ?? null,
        region: region ?? (sn.channelId ? raw.channelCountries?.[sn.channelId] ?? null : null),
        hashtags: focus ? extractHashtags(sn.title, sn.description).filter((h) => tagLooksEnglish(h)) : extractHashtags(sn.title, sn.description),
        metrics: {
          views: metric(v.statistics?.viewCount),
          likes: metric(v.statistics?.likeCount),
          comments: metric(v.statistics?.commentCount),
          shares: null,
          saves: null,
          liveViewers: live ? metric(v.liveStreamingDetails?.concurrentViewers) : null,
        },
        rankPosition: fromIds ? null : index + 1,
        categoryHint: sn.categoryId ?? null,
      });
    });
    return { ...base, endpoint: fromIds ? "videos.list:feeds" : "videos.list:mostPopular", items, creators: [...creators.values()], ...(focus ? { filteredOut } : {}) };
  }
}

export interface YtChannelStats {
  channelId: string;
  title: string | null;
  avatarUrl: string | null;
  handle: string | null;
  /** Where the channel says it is based (ISO 3166 alpha-2), null when it doesn't say. */
  country: string | null;
  subscribers: number | null; // null when hidden by the channel
  views: number | null;
  videoCount: number | null;
}

/** channels.list for up to 50 ids per call (1 quota unit each). Used to enrich creators of trending items. */
export async function fetchYoutubeChannelStats(ids: string[], ctx: AdapterContext): Promise<YtChannelStats[]> {
  const key = await ctx.secret("YOUTUBE_API_KEY");
  if (!key) throw new AdapterError("YouTube API key is not configured", "auth", false);
  const out: YtChannelStats[] = [];
  const unique = [...new Set(ids.filter((i) => /^[A-Za-z0-9_-]{10,40}$/.test(i)))];
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const url = `${API}/channels?part=snippet,statistics&maxResults=50&id=${chunk.join(",")}&key=${encodeURIComponent(key)}`;
    const { data } = await requestJson<{ items?: { id: string; snippet?: { title?: string; customUrl?: string; country?: string; thumbnails?: Record<string, { url: string }> }; statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean; viewCount?: string; videoCount?: string } }[] }>(url, {}, { fetch: ctx.fetch });
    for (const c of data.items ?? []) {
      if (!c.id) continue;
      out.push({
        channelId: c.id,
        title: c.snippet?.title ?? null,
        avatarUrl: (c.snippet?.thumbnails?.["default"] ?? c.snippet?.thumbnails?.["medium"])?.url ?? null,
        handle: c.snippet?.customUrl ?? null,
        country: c.snippet?.country ? c.snippet.country.toUpperCase() : null,
        subscribers: c.statistics?.hiddenSubscriberCount ? null : metric(c.statistics?.subscriberCount),
        views: metric(c.statistics?.viewCount),
        videoCount: metric(c.statistics?.videoCount),
      });
    }
  }
  return out;
}
