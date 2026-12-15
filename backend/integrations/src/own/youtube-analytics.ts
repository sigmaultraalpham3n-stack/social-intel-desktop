import type { AdapterContext } from "../sdk/adapter";
import { AdapterError } from "../sdk/errors";
import { requestJson } from "../sdk/http";

/**
 * Own YouTube channel through Google sign-in (official, free, read-only): YouTube Analytics API v2.
 *
 * What the API gives per video: views, watch time, average view duration, average % viewed (retention), likes,
 * dislikes, comments, shares, subscribers gained/lost, and the audience-retention curve (share of viewers still
 * watching at each point of the video).
 *
 * What it does NOT give: "returning viewers" / "new viewers" / "regular viewers". YouTube shows those only inside
 * YouTube Studio; no official API metric exists, so the app shows them as "Not available" instead of guessing.
 * Analytics numbers lag about 2 days behind (YouTube's own processing delay).
 */
export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/yt-analytics.readonly",
];
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const DATA_API = "https://www.googleapis.com/youtube/v3";
const ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";

export interface GoogleTokens {
  accessToken: string;
  refreshToken: string;
  scope: string;
  accessExpiresAt: string;
}

export function googleAuthorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const p = new URLSearchParams({
    client_id: clientId, redirect_uri: redirectUri, response_type: "code", scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline", prompt: "consent", include_granted_scopes: "true", state,
  });
  return `${AUTH}?${p}`;
}

interface TokenResponse { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; error?: string }

async function tokenRequest(body: Record<string, string>, ctx: AdapterContext): Promise<TokenResponse> {
  try {
    const { data } = await requestJson<TokenResponse>(TOKEN, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    }, { fetch: ctx.fetch });
    return data;
  } catch (err) {
    // 400 invalid_grant = the person revoked access or the refresh token expired: they need to sign in again.
    if (err instanceof AdapterError && (err.kind === "auth" || /400|401|invalid_grant/i.test(err.message))) {
      throw new AdapterError("Google sign-in expired or was revoked", "auth", false);
    }
    throw err;
  }
}

export async function exchangeGoogleCode(clientId: string, clientSecret: string, code: string, redirectUri: string, ctx: AdapterContext): Promise<GoogleTokens> {
  const r = await tokenRequest({ client_id: clientId, client_secret: clientSecret, code, grant_type: "authorization_code", redirect_uri: redirectUri }, ctx);
  if (!r.access_token || !r.refresh_token) throw new AdapterError(`Google token request failed: ${r.error ?? "no token returned"}`, "auth", false);
  return {
    accessToken: r.access_token, refreshToken: r.refresh_token, scope: r.scope ?? "",
    accessExpiresAt: new Date(ctx.now().getTime() + (r.expires_in ?? 3600) * 1000).toISOString(),
  };
}

/** Google keeps the same refresh token on refresh; only the access token changes. */
export async function refreshGoogleTokens(clientId: string, clientSecret: string, tokens: GoogleTokens, ctx: AdapterContext): Promise<GoogleTokens> {
  const r = await tokenRequest({ client_id: clientId, client_secret: clientSecret, grant_type: "refresh_token", refresh_token: tokens.refreshToken }, ctx);
  if (!r.access_token) throw new AdapterError("Google sign-in expired or was revoked", "auth", false);
  return {
    ...tokens, accessToken: r.access_token, scope: r.scope ?? tokens.scope,
    refreshToken: r.refresh_token ?? tokens.refreshToken,
    accessExpiresAt: new Date(ctx.now().getTime() + (r.expires_in ?? 3600) * 1000).toISOString(),
  };
}

/** The signed-in person's own channel (channels.list mine=true): id and handle. */
export async function fetchMyChannel(accessToken: string, ctx: AdapterContext): Promise<{ channelId: string; handle: string | null; title: string | null }> {
  const { data } = await requestJson<{ items?: { id: string; snippet?: { title?: string; customUrl?: string } }[] }>(
    `${DATA_API}/channels?part=snippet&mine=true`, { headers: { Authorization: `Bearer ${accessToken}` } }, { fetch: ctx.fetch });
  const ch = data.items?.[0];
  if (!ch) throw new AdapterError("This Google account has no YouTube channel", "not_available", false);
  return { channelId: ch.id, handle: ch.snippet?.customUrl ?? null, title: ch.snippet?.title ?? null };
}

export interface VideoAnalytics {
  videoId: string;
  views: number | null;
  watchMinutes: number | null;
  avgViewDurationS: number | null;
  avgViewPct: number | null;
  likes: number | null;
  dislikes: number | null;
  comments: number | null;
  shares: number | null;
  subscribersGained: number | null;
  subscribersLost: number | null;
}
export interface ChannelAnalytics extends Omit<VideoAnalytics, "videoId"> { days: number }
/** One point of the audience-retention curve: at `at` (0..1 of the video), `ratio` of viewers still watching (can exceed 1 on rewatches). */
export interface RetentionPoint { at: number; ratio: number; relative: number | null }

const METRICS = ["views", "estimatedMinutesWatched", "averageViewDuration", "averageViewPercentage", "likes", "dislikes", "comments", "shares", "subscribersGained", "subscribersLost"] as const;

interface Report { columnHeaders?: { name: string }[]; rows?: unknown[][] }

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const day = (d: Date) => d.toISOString().slice(0, 10);

async function report(accessToken: string, params: Record<string, string>, ctx: AdapterContext): Promise<Report> {
  const p = new URLSearchParams({ ids: "channel==MINE", ...params });
  const { data } = await requestJson<Report>(`${ANALYTICS}?${p}`, { headers: { Authorization: `Bearer ${accessToken}` } }, { fetch: ctx.fetch });
  return data;
}

function rowsAsObjects(r: Report): Record<string, unknown>[] {
  const names = (r.columnHeaders ?? []).map((h) => h.name);
  return (r.rows ?? []).map((row) => Object.fromEntries(names.map((n, i) => [n, row[i]])));
}

function toMetrics(o: Record<string, unknown>): Omit<VideoAnalytics, "videoId"> {
  return {
    views: num(o["views"]), watchMinutes: num(o["estimatedMinutesWatched"]), avgViewDurationS: num(o["averageViewDuration"]),
    avgViewPct: num(o["averageViewPercentage"]), likes: num(o["likes"]), dislikes: num(o["dislikes"]), comments: num(o["comments"]),
    shares: num(o["shares"]), subscribersGained: num(o["subscribersGained"]), subscribersLost: num(o["subscribersLost"]),
  };
}

/** Lifetime analytics for up to 200 of the person's videos, in one request. */
export async function fetchVideoAnalytics(accessToken: string, videoIds: string[], ctx: AdapterContext): Promise<VideoAnalytics[]> {
  const ids = [...new Set(videoIds)].filter((id) => /^[A-Za-z0-9_-]{6,20}$/.test(id)).slice(0, 200);
  if (!ids.length) return [];
  const r = await report(accessToken, {
    startDate: "2005-04-23", endDate: day(ctx.now()), metrics: METRICS.join(","), dimensions: "video",
    filters: `video==${ids.join(",")}`, sort: "-views", maxResults: String(ids.length),
  }, ctx);
  return rowsAsObjects(r).filter((o) => typeof o["video"] === "string").map((o) => ({ videoId: o["video"] as string, ...toMetrics(o) }));
}

/** Channel totals for the last `days` days. */
export async function fetchChannelAnalytics(accessToken: string, ctx: AdapterContext, days = 28): Promise<ChannelAnalytics> {
  const end = ctx.now();
  const start = new Date(end.getTime() - days * 86400_000);
  const r = await report(accessToken, { startDate: day(start), endDate: day(end), metrics: METRICS.join(",") }, ctx);
  const o = rowsAsObjects(r)[0] ?? {};
  return { days, ...toMetrics(o) };
}

/** Audience-retention curve of one video (YouTube returns ~100 points). Empty when YouTube has too little data. */
export async function fetchRetentionCurve(accessToken: string, videoId: string, ctx: AdapterContext): Promise<RetentionPoint[]> {
  if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return [];
  const r = await report(accessToken, {
    startDate: "2005-04-23", endDate: day(ctx.now()), metrics: "audienceWatchRatio,relativeRetentionPerformance",
    dimensions: "elapsedVideoTimeRatio", filters: `video==${videoId}`, sort: "elapsedVideoTimeRatio",
  }, ctx);
  return rowsAsObjects(r)
    .map((o) => ({ at: num(o["elapsedVideoTimeRatio"]), ratio: num(o["audienceWatchRatio"]), relative: num(o["relativeRetentionPerformance"]) }))
    .filter((p): p is RetentionPoint => p.at !== null && p.ratio !== null);
}
