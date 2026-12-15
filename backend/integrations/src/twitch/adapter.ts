import type { CapabilityReport } from "@sid/types";
import type { AdapterContext, CollectJob, CostEstimate, NormalizedBatch, NormalizedCreator, NormalizedItem, PlatformAdapter } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson } from "../sdk/http";
import { TokenBucket } from "../sdk/rate-limiter";
import { focusOn, northAmericaFocus, tagLooksEnglish } from "../focus/language";

/**
 * Twitch Helix adapter (official, free; app access token via client credentials; 800 points/min).
 * Job kinds:
 *   top_streams  GET /helix/streams (sorted by viewers)          params: pages? (1-10, 100 per page), language?
 *   top_clips    GET /helix/games/top, then GET /helix/clips per game, created in the last `hours`
 *                                                                 params: games? (1-20), clipsPerGame? (1-100), hours? (1-168)
 * With params.focus = "na-en": streams are requested with language=en, clips are kept only when Twitch tags them English,
 * both need an English-looking title, and streams tagged with another language or region ("Español", "Brasil", "UK")
 * are dropped. Twitch doesn't say where a streamer is based, so tags are the closest thing to a region check.
 * Metrics Twitch does not provide (likes, comments, shares, saves; follower counts here) stay null.
 */

const HELIX = "https://api.twitch.tv/helix";
const TOKEN_URL = "https://id.twitch.tv/oauth2/token";

export interface TwStream {
  id: string;
  user_id: string;
  user_login: string;
  user_name: string;
  game_id?: string;
  game_name?: string;
  type?: string;
  title?: string;
  tags?: string[] | null;
  viewer_count?: number;
  started_at?: string;
  language?: string;
  thumbnail_url?: string;
}
export interface TwGame { id: string; name: string }
export interface TwClip {
  id: string;
  url: string;
  broadcaster_id: string;
  broadcaster_name: string;
  game_id?: string;
  language?: string;
  title?: string;
  view_count?: number;
  created_at?: string;
  thumbnail_url?: string;
  duration?: number;
  /** The VOD this clip was cut from ("" when the VOD isn't available) and the clip's start inside it, in seconds. */
  video_id?: string;
  vod_offset?: number | null;
}
export interface Page<T> { data?: T[]; pagination?: { cursor?: string } }

export type TwitchRaw =
  | { kind: "top_streams"; streams: TwStream[] }
  | { kind: "top_clips"; games: TwGame[]; clips: TwClip[] };

const clamp = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Number(v ?? dflt);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : dflt;
};
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const sizedThumb = (url: string | undefined) => (url ? url.replace("{width}", "640").replace("{height}", "360") : null);

export class TwitchAdapter implements PlatformAdapter<TwitchRaw> {
  readonly platform = "twitch" as const;
  // 800 points/minute for app tokens; stay far below it.
  private readonly limiter = new TokenBucket(10, 5);
  private token: { value: string; expiresAt: number } | null = null;

  async capabilities(ctx: AdapterContext): Promise<CapabilityReport> {
    const ok = (await ctx.secret("TWITCH_CLIENT_ID")) && (await ctx.secret("TWITCH_CLIENT_SECRET"));
    const status = ok ? "available" : "unavailable";
    const note = ok ? undefined : "TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET not set";
    return {
      platform: "twitch",
      checkedAt: ctx.now().toISOString(),
      capabilities: {
        "discover.livestreams": { status, ...(note ? { note } : {}) },
        "discover.clips": { status, ...(note ? { note } : {}) },
        "metric.liveViewers": { status },
        "metric.views": { status, note: "Clips only; live streams report concurrent viewers instead" },
        "metric.likes": { status: "unavailable", note: "Not provided by Twitch" },
        "metric.comments": { status: "unavailable", note: "Not provided by Twitch" },
        "metric.shares": { status: "unavailable", note: "Not provided by Twitch" },
      },
    };
  }

  estimateCost(job: CollectJob): CostEstimate {
    const units = job.kind === "top_clips" ? 1 + clamp(job.params["games"], 1, 20, 10) : clamp(job.params["pages"], 1, 10, 2);
    return { provider: "twitch", endpoint: job.kind === "top_clips" ? "helix:games/top+clips" : "helix:streams", units, usd: 0 };
  }

  private async appToken(ctx: AdapterContext, clientId: string, clientSecret: string): Promise<string> {
    const nowMs = ctx.now().getTime();
    if (this.token && this.token.expiresAt - 60_000 > nowMs) return this.token.value;
    const body = new URLSearchParams({ client_id: clientId, client_secret: clientSecret, grant_type: "client_credentials" });
    let data: { access_token?: string; expires_in?: number };
    try {
      ({ data } = await requestJson<{ access_token?: string; expires_in?: number }>(
        TOKEN_URL,
        { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body },
        { fetch: ctx.fetch },
      ));
    } catch (err) {
      // Twitch answers 400 for a wrong client id/secret.
      if (err instanceof AdapterError && err.kind !== "network" && err.kind !== "rate_limited") {
        throw new AdapterError("Twitch rejected the client id/secret", "auth", false, undefined, { cause: err });
      }
      throw err;
    }
    if (!data.access_token) throw new AdapterError("Twitch token response had no access_token", "invalid_response", false);
    this.token = { value: data.access_token, expiresAt: nowMs + (data.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }

  /** One Helix GET with the app token (also used by account tracking and highlights). */
  async helixGet<T>(ctx: AdapterContext, path: string, params: URLSearchParams): Promise<Page<T>> {
    const clientId = await ctx.secret("TWITCH_CLIENT_ID");
    const clientSecret = await ctx.secret("TWITCH_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new AdapterError("Twitch client id/secret are not configured", "auth", false);
    const token = await this.appToken(ctx, clientId, clientSecret);
    try {
      return (await requestJson<Page<T>>(`${HELIX}${path}?${params}`, { headers: { "Client-Id": clientId, Authorization: `Bearer ${token}` } }, { fetch: ctx.fetch, limiter: this.limiter })).data;
    } catch (err) {
      if (err instanceof AdapterError && err.kind === "auth") this.token = null; // expired/revoked: fetch a new one next time
      throw err;
    }
  }

  async collect(job: CollectJob, ctx: AdapterContext): Promise<TwitchRaw> {
    if (!(await ctx.secret("TWITCH_CLIENT_ID")) || !(await ctx.secret("TWITCH_CLIENT_SECRET"))) {
      throw new AdapterError("Twitch client id/secret are not configured", "auth", false);
    }
    const get = <T>(path: string, params: URLSearchParams) => this.helixGet<T>(ctx, path, params);

    if (job.kind === "top_streams") {
      const pages = clamp(job.params["pages"], 1, 10, 2);
      const streams: TwStream[] = [];
      let cursor: string | undefined;
      for (let i = 0; i < pages; i++) {
        const p = new URLSearchParams({ first: "100", type: "live" });
        const lang = focusOn(job) ? "en" : job.params["language"];
        if (typeof lang === "string" && /^[a-z]{2}$/.test(lang)) p.set("language", lang);
        if (cursor) p.set("after", cursor);
        const page = await get<TwStream>("/streams", p);
        streams.push(...(page.data ?? []));
        cursor = page.pagination?.cursor;
        if (!cursor) break;
      }
      return { kind: "top_streams", streams };
    }

    if (job.kind === "top_clips") {
      const gameCount = clamp(job.params["games"], 1, 20, 10);
      const perGame = clamp(job.params["clipsPerGame"], 1, 100, 20);
      const hours = clamp(job.params["hours"], 1, 168, 24);
      const games = ((await get<TwGame>("/games/top", new URLSearchParams({ first: String(gameCount) }))).data ?? []).slice(0, gameCount);
      const startedAt = new Date(ctx.now().getTime() - hours * 3600_000).toISOString();
      const clips: TwClip[] = [];
      for (const g of games) {
        const page = await get<TwClip>("/clips", new URLSearchParams({ game_id: g.id, first: String(perGame), started_at: startedAt }));
        clips.push(...(page.data ?? []));
      }
      return { kind: "top_clips", games, clips };
    }
    throw new AdapterError(`Unknown Twitch job kind ${job.kind}`, "not_available", false);
  }

  normalize(raw: TwitchRaw, job: CollectJob, observedAt: string): NormalizedBatch {
    const creators = new Map<string, NormalizedCreator>();
    const items: NormalizedItem[] = [];
    const focus = focusOn(job);
    let filteredOut = 0;
    // Twitch tags every stream and clip with its broadcast language; null/"other" falls back to the title check.
    const drop = (language: string | undefined, title: string | undefined, tags?: string[] | null) => {
      if (!focus || northAmericaFocus({ languages: [language === "other" ? null : language], title, tags }).keep) return false;
      filteredOut++;
      return true;
    };
    const emptyMetrics = { views: null, likes: null, comments: null, shares: null, saves: null, liveViewers: null };

    if (raw.kind === "top_streams") {
      if (!Array.isArray(raw.streams)) throw new Error("streams response has no data array");
      raw.streams.forEach((s, index) => {
        if (!s.id || !s.user_id || !s.user_login) return; // malformed: skip rather than guess
        if (drop(s.language, s.title, s.tags)) return;
        creators.set(s.user_id, {
          externalId: s.user_id, handle: s.user_login, displayName: s.user_name ?? null,
          profileUrl: `https://www.twitch.tv/${s.user_login}`, avatarUrl: null, followers: null, totalViews: null, videoCount: null,
        });
        items.push({
          externalId: s.id,
          contentType: "livestream",
          url: `https://www.twitch.tv/${s.user_login}`,
          title: s.title ?? null,
          description: null,
          thumbnailUrl: sizedThumb(s.thumbnail_url),
          creatorExternalId: s.user_id,
          publishedAt: s.started_at ?? null,
          durationS: null,
          language: s.language ?? null,
          region: null,
          hashtags: [...new Set((s.tags ?? []).map((t) => t.toLowerCase()).filter((t) => !focus || tagLooksEnglish(t)))],
          metrics: { ...emptyMetrics, liveViewers: num(s.viewer_count) },
          rankPosition: index + 1,
          categoryHint: s.game_name ?? null,
        });
      });
      return { platform: "twitch", provider: "twitch", endpoint: "helix:streams", observedAt, items, creators: [...creators.values()], ...(focus ? { filteredOut } : {}) };
    }

    if (!Array.isArray(raw.clips)) throw new Error("clips response has no data array");
    const gameNames = new Map(raw.games.map((g) => [g.id, g.name]));
    const rankInGame = new Map<string, number>(); // Twitch returns each game's clips most-viewed first
    raw.clips.forEach((c) => {
      if (!c.id || !c.url || !c.broadcaster_id) return;
      if (drop(c.language, c.title)) return;
      const rank = (rankInGame.get(c.game_id ?? "") ?? 0) + 1;
      rankInGame.set(c.game_id ?? "", rank);
      if (!creators.has(c.broadcaster_id)) {
        creators.set(c.broadcaster_id, {
          externalId: c.broadcaster_id, handle: null, displayName: c.broadcaster_name ?? null, profileUrl: null, avatarUrl: null,
          followers: null, totalViews: null, videoCount: null, partial: true,
        });
      }
      items.push({
        externalId: c.id,
        contentType: "clip",
        url: c.url,
        title: c.title ?? null,
        description: null,
        thumbnailUrl: c.thumbnail_url ?? null,
        creatorExternalId: c.broadcaster_id,
        publishedAt: c.created_at ?? null,
        durationS: num(c.duration) === null ? null : Math.round(c.duration!),
        language: c.language ?? null,
        region: null,
        hashtags: [],
        metrics: { ...emptyMetrics, views: num(c.view_count) },
        rankPosition: rank,
        categoryHint: (c.game_id && gameNames.get(c.game_id)) ?? null,
      });
    });
    return { platform: "twitch", provider: "twitch", endpoint: "helix:games/top+clips", observedAt, items, creators: [...creators.values()], ...(focus ? { filteredOut } : {}) };
  }
}
