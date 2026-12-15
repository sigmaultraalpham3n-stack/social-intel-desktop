/** North American (US / Canada), English-language videos (see backend/integrations/src/focus/language.ts). */
export const CONTENT_FOCUS = "na-en";

/** What svc_scan_guard() reports before a wide YouTube scan. */
export interface ScanGuard {
  /** Database size in MB (the free plan allows 500). */
  db_mb: number;
  /** YouTube quota units logged in the last 24 hours (the free daily quota is 10,000). */
  youtube_units_24h: number;
  /** Channels in the feed pool. */
  pool_size: number;
}

export interface FeedPlan {
  feeds: number;
  countryChecks: number;
  expand: number;
  maxVideos: number;
  reason: string | null;
}

/** Free daily YouTube quota and the share the wide scan may push it to. */
export const YOUTUBE_DAILY_QUOTA = 10_000;
export const QUOTA_STOP = 8_500;
export const QUOTA_NO_EXPAND = 7_000;
/** Database size (MB) at which the scan slows down, and at which it stops adding videos. */
export const DB_SLOW_MB = 380;
export const DB_STOP_MB = 450;
export const POOL_CAP = 15_000;

/** How much a run of collect-youtube-feeds may do, given quota used and database size. */
export function feedPlan(g: ScanGuard): FeedPlan {
  if (g.youtube_units_24h >= QUOTA_STOP) return { feeds: 0, countryChecks: 0, expand: 0, maxVideos: 0, reason: "YouTube quota nearly used up" };
  if (g.db_mb >= DB_STOP_MB) return { feeds: 0, countryChecks: 0, expand: 0, maxVideos: 0, reason: "database near the 500 MB free limit" };
  const slow = g.db_mb >= DB_SLOW_MB;
  const expand = slow || g.youtube_units_24h >= QUOTA_NO_EXPAND || g.pool_size >= POOL_CAP ? 0 : 10;
  return { feeds: slow ? 150 : 400, countryChecks: 500, expand, maxVideos: slow ? 300 : 1000, reason: null };
}
