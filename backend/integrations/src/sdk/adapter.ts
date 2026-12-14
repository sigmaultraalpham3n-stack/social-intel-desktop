import type { Logger, PlatformId, ContentType } from "@sid/shared";
import type { CapabilityReport, MetricValue } from "@sid/types";

/** What a collection run should fetch. Adapters define their own `kind` values (e.g. 'charts', 'top_streams'). */
export interface CollectJob {
  platform: PlatformId;
  kind: string;
  params: Record<string, string | number | boolean | string[]>;
}

export interface CostEstimate {
  provider: string; // budget scope, e.g. 'x', 'youtube'
  endpoint: string;
  units: number;
  usd: number; // 0 for free APIs; still logged for usage statistics
}

export interface NormalizedCreator {
  externalId: string;
  handle: string | null;
  displayName: string | null;
  profileUrl: string | null;
  avatarUrl: string | null;
  followers: MetricValue;
  totalViews: MetricValue;
  videoCount: MetricValue;
  /** True when the source lacks profile fields (e.g. handle); the store then never overwrites a fuller record. */
  partial?: boolean;
}

export interface NormalizedItem {
  externalId: string;
  contentType: ContentType;
  url: string;
  title: string | null;
  description: string | null;
  thumbnailUrl: string | null;
  creatorExternalId: string | null;
  publishedAt: string | null;
  durationS: number | null;
  language: string | null;
  region: string | null;
  hashtags: string[];
  /** Metrics exactly as the source returned them; null when not provided. */
  metrics: {
    views: MetricValue;
    likes: MetricValue;
    comments: MetricValue;
    shares: MetricValue;
    saves: MetricValue;
    liveViewers: MetricValue;
  };
  rankPosition: number | null;
  /** Source category id/name when the platform provides one (used as a genre hint). */
  categoryHint: string | null;
}

export interface NormalizedBatch {
  platform: PlatformId;
  provider: string;
  endpoint: string;
  observedAt: string;
  items: NormalizedItem[];
  creators: NormalizedCreator[];
  /** Items the source returned that the content focus (US / English) left out. */
  filteredOut?: number;
}

export interface AdapterContext {
  log: Logger;
  fetch: typeof fetch;
  now: () => Date;
  /** Reads a credential from the server-side secret store. Never logged, never returned to clients. */
  secret: (name: string) => Promise<string | null>;
}

export interface PlatformAdapter<Raw = unknown> {
  readonly platform: PlatformId;
  capabilities(ctx: AdapterContext): Promise<CapabilityReport>;
  estimateCost(job: CollectJob): CostEstimate;
  collect(job: CollectJob, ctx: AdapterContext): Promise<Raw>;
  normalize(raw: Raw, job: CollectJob, observedAt: string): NormalizedBatch;
}
