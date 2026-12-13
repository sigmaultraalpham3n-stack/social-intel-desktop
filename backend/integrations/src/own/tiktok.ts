import type { AdapterContext } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson } from "../sdk/http";

/**
 * TikTok Login Kit + Display API (official, free, read-only, own account only).
 * Scopes: user.info.basic, user.info.profile, user.info.stats, video.list.
 * Access tokens last ~24 h; refresh tokens ~365 days. Tokens are stored in Vault by the caller.
 */
export const TIKTOK_SCOPES = ["user.info.basic", "user.info.profile", "user.info.stats", "video.list"];
const AUTH = "https://www.tiktok.com/v2/auth/authorize/";
const TOKEN = "https://open.tiktokapis.com/v2/oauth/token/";
const API = "https://open.tiktokapis.com/v2";

export interface TikTokTokens {
  accessToken: string;
  refreshToken: string;
  openId: string;
  scope: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
}

export function tiktokAuthorizeUrl(clientKey: string, redirectUri: string, state: string): string {
  const p = new URLSearchParams({ client_key: clientKey, scope: TIKTOK_SCOPES.join(","), response_type: "code", redirect_uri: redirectUri, state });
  return `${AUTH}?${p}`;
}

interface TokenResponse {
  access_token?: string; refresh_token?: string; open_id?: string; scope?: string;
  expires_in?: number; refresh_expires_in?: number; error?: string; error_description?: string;
}

function toTokens(r: TokenResponse, now: Date): TikTokTokens {
  if (!r.access_token || !r.refresh_token || !r.open_id) {
    throw new AdapterError(`TikTok token request failed: ${r.error ?? "no token returned"}`, "auth", false);
  }
  return {
    accessToken: r.access_token,
    refreshToken: r.refresh_token,
    openId: r.open_id,
    scope: r.scope ?? "",
    accessExpiresAt: new Date(now.getTime() + (r.expires_in ?? 86400) * 1000).toISOString(),
    refreshExpiresAt: new Date(now.getTime() + (r.refresh_expires_in ?? 31536000) * 1000).toISOString(),
  };
}

async function tokenRequest(body: Record<string, string>, ctx: AdapterContext): Promise<TikTokTokens> {
  const { data } = await requestJson<TokenResponse>(TOKEN, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  }, { fetch: ctx.fetch });
  return toTokens(data, ctx.now());
}

export const exchangeTikTokCode = (clientKey: string, clientSecret: string, code: string, redirectUri: string, ctx: AdapterContext) =>
  tokenRequest({ client_key: clientKey, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri }, ctx);

export const refreshTikTokTokens = (clientKey: string, clientSecret: string, refreshToken: string, ctx: AdapterContext) =>
  tokenRequest({ client_key: clientKey, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: refreshToken }, ctx);

export interface TikTokProfile {
  openId: string; username: string | null; displayName: string | null; avatarUrl: string | null;
  followers: number | null; following: number | null; likes: number | null; videoCount: number | null;
}
export interface TikTokVideo {
  id: string; title: string | null; createdAt: string | null; coverUrl: string | null; url: string | null; durationS: number | null;
  views: number | null; likes: number | null; comments: number | null; shares: number | null;
}

const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
interface Envelope<T> { data?: T; error?: { code?: string; message?: string } }

function unwrap<T>(r: Envelope<T>, what: string): T {
  if (r.error && r.error.code && r.error.code !== "ok") {
    const auth = /token|scope|access/i.test(r.error.code);
    throw new AdapterError(`TikTok ${what}: ${r.error.code}`, auth ? "auth" : "upstream", false);
  }
  if (!r.data) throw new AdapterError(`TikTok ${what}: empty response`, "invalid_response", false);
  return r.data;
}

export async function fetchTikTokProfile(accessToken: string, ctx: AdapterContext): Promise<TikTokProfile> {
  const fields = "open_id,username,display_name,avatar_url,follower_count,following_count,likes_count,video_count";
  const { data } = await requestJson<Envelope<{ user?: Record<string, unknown> }>>(`${API}/user/info/?fields=${fields}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  }, { fetch: ctx.fetch });
  const u = unwrap(data, "user info").user ?? {};
  return {
    openId: String(u["open_id"] ?? ""),
    username: typeof u["username"] === "string" ? u["username"] : null,
    displayName: typeof u["display_name"] === "string" ? u["display_name"] : null,
    avatarUrl: typeof u["avatar_url"] === "string" ? u["avatar_url"] : null,
    followers: n(u["follower_count"]), following: n(u["following_count"]), likes: n(u["likes_count"]), videoCount: n(u["video_count"]),
  };
}

export async function fetchTikTokVideos(accessToken: string, ctx: AdapterContext, max = 60): Promise<TikTokVideo[]> {
  const fields = "id,title,video_description,create_time,cover_image_url,share_url,duration,view_count,like_count,comment_count,share_count";
  const out: TikTokVideo[] = [];
  let cursor: number | undefined;
  while (out.length < max) {
    const { data } = await requestJson<Envelope<{ videos?: Record<string, unknown>[]; cursor?: number; has_more?: boolean }>>(
      `${API}/video/list/?fields=${fields}`,
      { method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "content-type": "application/json" },
        body: JSON.stringify({ max_count: 20, ...(cursor !== undefined ? { cursor } : {}) }) },
      { fetch: ctx.fetch },
    );
    const page = unwrap(data, "video list");
    for (const v of page.videos ?? []) {
      if (typeof v["id"] !== "string" && typeof v["id"] !== "number") continue;
      const created = n(v["create_time"]);
      out.push({
        id: String(v["id"]),
        title: (typeof v["title"] === "string" && v["title"]) || (typeof v["video_description"] === "string" ? v["video_description"].slice(0, 200) : null),
        createdAt: created === null ? null : new Date(created * 1000).toISOString(),
        coverUrl: typeof v["cover_image_url"] === "string" ? v["cover_image_url"] : null,
        url: typeof v["share_url"] === "string" ? v["share_url"] : null,
        durationS: n(v["duration"]),
        views: n(v["view_count"]), likes: n(v["like_count"]), comments: n(v["comment_count"]), shares: n(v["share_count"]),
      });
    }
    if (!page.has_more || page.cursor === undefined) break;
    cursor = page.cursor;
  }
  return out.slice(0, max);
}
