import type { AccountRef } from "@sid/shared";
import type { AdapterContext, NormalizedItem } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson } from "../sdk/http";
import { TokenBucket } from "../sdk/rate-limiter";
import type { TrackedSnapshot } from "../tracked/tracked";

/**
 * Kick public API (official, free; app access token via client credentials from id.kick.com).
 * Used for tracked accounts only: GET /public/v1/channels?slug= gives the channel, its title, category and
 * whether it's live (with viewer count). As of 2026-12 the public API has no VOD or clip endpoints, so Kick
 * channels get live status and stream snapshots but no highlights. Follower counts aren't provided either.
 */
const API = "https://api.kick.com/public/v1";
const TOKEN_URL = "https://id.kick.com/oauth/token";

export interface KickChannel {
  broadcaster_user_id: number;
  slug: string;
  stream_title?: string | null;
  channel_description?: string | null;
  banner_picture?: string | null;
  category?: { id?: number; name?: string } | null;
  stream?: { is_live?: boolean; language?: string; start_time?: string; thumbnail?: string; viewer_count?: number; url?: string } | null;
}

export class KickApi {
  private readonly limiter = new TokenBucket(5, 2);
  private token: { value: string; expiresAt: number } | null = null;

  private async appToken(ctx: AdapterContext): Promise<string> {
    const clientId = await ctx.secret("KICK_CLIENT_ID");
    const clientSecret = await ctx.secret("KICK_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new AdapterError("Kick isn't connected yet (KICK_CLIENT_ID / KICK_CLIENT_SECRET not set)", "auth", false);
    const nowMs = ctx.now().getTime();
    if (this.token && this.token.expiresAt - 60_000 > nowMs) return this.token.value;
    const body = new URLSearchParams({ grant_type: "client_credentials", client_id: clientId, client_secret: clientSecret });
    let data: { access_token?: string; expires_in?: number | string };
    try {
      ({ data } = await requestJson<{ access_token?: string; expires_in?: number | string }>(
        TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body }, { fetch: ctx.fetch }));
    } catch (err) {
      if (err instanceof AdapterError && err.kind !== "network" && err.kind !== "rate_limited") {
        throw new AdapterError("Kick rejected the client id/secret", "auth", false, undefined, { cause: err });
      }
      throw err;
    }
    if (!data.access_token) throw new AdapterError("Kick token response had no access_token", "invalid_response", false);
    this.token = { value: data.access_token, expiresAt: nowMs + (Number(data.expires_in) || 3600) * 1000 };
    return this.token.value;
  }

  async get<T>(ctx: AdapterContext, path: string, params: URLSearchParams): Promise<{ data?: T[] }> {
    const token = await this.appToken(ctx);
    try {
      return (await requestJson<{ data?: T[] }>(`${API}${path}?${params}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } }, { fetch: ctx.fetch, limiter: this.limiter })).data;
    } catch (err) {
      if (err instanceof AdapterError && err.kind === "auth") this.token = null;
      throw err;
    }
  }
}

const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

export function kickTrackedSnapshot(ch: KickChannel, observedAt: string): TrackedSnapshot {
  const id = String(ch.broadcaster_user_id);
  const profileUrl = `https://kick.com/${ch.slug}`;
  const items: NormalizedItem[] = [];
  const s = ch.stream;
  const live = s?.is_live === true;
  if (live) {
    // The public API has no stream id; the broadcaster id plus start time identifies one broadcast.
    const started = s?.start_time && Number.isFinite(Date.parse(s.start_time)) ? new Date(s.start_time).toISOString() : null;
    items.push({
      externalId: `${id}:${started ?? observedAt.slice(0, 13)}`, contentType: "livestream", url: profileUrl,
      title: ch.stream_title ?? null, description: null, thumbnailUrl: s?.thumbnail ?? null, creatorExternalId: id,
      publishedAt: started, durationS: null, language: s?.language ?? null, region: null, hashtags: [],
      metrics: { views: null, likes: null, comments: null, shares: null, saves: null, liveViewers: n(s?.viewer_count) },
      rankPosition: null, categoryHint: ch.category?.name ?? null,
    });
  }
  return {
    profile: { externalId: id, handle: ch.slug, displayName: ch.slug, profileUrl, avatarUrl: null, followers: null, totalViews: null, videoCount: null },
    batch: {
      platform: "kick", provider: "kick", endpoint: "tracked:channel", observedAt, items,
      creators: [{ externalId: id, handle: ch.slug, displayName: ch.slug, profileUrl, avatarUrl: null, followers: null, totalViews: null, videoCount: null }],
    },
    highlights: new Map(),
    live,
  };
}

export async function fetchTrackedKick(ref: Extract<AccountRef, { platform: "kick" }>, kick: KickApi, ctx: AdapterContext): Promise<TrackedSnapshot> {
  const ch = (await kick.get<KickChannel>(ctx, "/channels", new URLSearchParams({ slug: ref.value }))).data?.[0];
  if (!ch || typeof ch.broadcaster_user_id !== "number" || !ch.slug) throw new AdapterError(`No Kick channel found for ${ref.value}`, "not_available", false);
  return kickTrackedSnapshot(ch, ctx.now().toISOString());
}
