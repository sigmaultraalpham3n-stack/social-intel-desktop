import type { ContentType, PlatformId } from "@sid/shared";

/**
 * A metric value as reported by a source. `null` means the source did not provide it.
 * The UI must render null as "Not available", never as 0.
 */
export type MetricValue = number | null;

export type TrendStage = "established" | "emerging" | "early";
export type Confidence = "high" | "moderate" | "low" | "insufficient";
export type CapabilityStatus = "available" | "needs_approval" | "unavailable" | "paid";

export interface SourceAttribution {
  provider: string;
  endpoint: string;
  fetchedAt: string; // ISO-8601 UTC
  sourceUrl: string | null;
}

export interface ContentItem {
  id: string;
  platform: PlatformId;
  contentType: ContentType;
  externalId: string;
  url: string;
  title: string | null;
  description: string | null;
  thumbnailUrl: string | null;
  creatorId: string | null;
  publishedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface ContentObservation {
  itemId: string;
  observedAt: string;
  views: MetricValue;
  likes: MetricValue;
  comments: MetricValue;
  shares: MetricValue;
  saves: MetricValue;
  liveViewers: MetricValue;
  source: SourceAttribution;
}

export interface CapabilityReport {
  platform: PlatformId;
  checkedAt: string;
  capabilities: Record<string, { status: CapabilityStatus; note?: string }>;
}
