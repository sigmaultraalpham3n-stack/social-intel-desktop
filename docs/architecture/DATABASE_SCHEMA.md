# Database Schema (Supabase Postgres)

Draft for Phase 1. Implemented as numbered SQL migrations in `/packages/database/migrations`. Every table has `owner_id uuid not null default auth.uid()` plus RLS policy `owner_id = auth.uid()` (omitted below for brevity). Timestamps are `timestamptz` in UTC.

## Reference data
| Table | Key columns |
|---|---|
| `platforms` | `id text pk` ('youtube','twitch','x','threads','instagram','facebook','pinterest','tiktok','reddit'), `display_name`, `enabled bool` |
| `platform_capabilities` | `platform_id`, `capability` (e.g. 'discover.videos','metric.shares','own.insights'), `status` ('available','needs_approval','unavailable','paid'), `checked_at`, `note` |
| `content_types` | `id text pk`: video, post, reel, short, image, hashtag, sound, audio, comment, discussion, livestream, vod |
| `genres` | `id serial`, `slug`, `name`, `parent_id null`, `is_custom bool` (seeded with the 25 initial genres; user can add) |

## Content and observations
| Table | Key columns | Notes |
|---|---|---|
| `creators` | `id uuid`, `platform_id`, `external_id`, `handle`, `display_name`, `profile_url`, `avatar_url`, `first_seen_at`, `last_seen_at` | unique (`platform_id`,`external_id`) |
| `creator_observations` | `creator_id`, `observed_at`, `followers`, `total_views`, `video_count`, `source_provider`, `source_endpoint` | null = not provided (never 0) |
| `content_items` | `id uuid`, `platform_id`, `content_type`, `external_id`, `url`, `title`, `description`, `thumbnail_url`, `creator_id`, `published_at`, `duration_s`, `language`, `region`, `first_seen_at`, `last_seen_at`, `content_hash`, `retention_class` | unique (`platform_id`,`external_id`) |
| `content_observations` | `id bigserial`, `item_id`, `observed_at`, `views`, `likes`, `comments`, `shares`, `saves`, `live_viewers`, `rank_position`, `source_provider`, `source_endpoint`, `raw_ref` | append-only; partition by month; metrics nullable |
| `content_observations_hourly`, `_daily` | `item_id`, `bucket`, min/max/last of each metric, `n_obs` | nightly roll-ups so raw rows can expire |
| `hashtags` | `id`, `platform_id`, `tag` | |
| `sounds` | `id`, `platform_id`, `external_id`, `title`, `artist`, `url` | |
| `item_hashtags`, `item_sounds` | link tables | |
| `item_genres` | `item_id`, `genre_id`, `confidence`, `method` ('ai','rule','user') | |
| `item_embeddings` | `item_id`, `embedding vector(384)`, `model` | HNSW index |

## Trends
| Table | Key columns |
|---|---|
| `topics` | `id uuid`, `label`, `summary`, `status` ('active','dormant'), `first_observed_at`, `last_active_at`, `centroid vector(384)` |
| `topic_items` | `topic_id`, `item_id`, `similarity`, `added_at`, `method` |
| `topic_observations` | `topic_id`, `observed_at`, `score`, `stage` ('established','emerging','early'), `confidence` ('high','moderate','low','insufficient'), `platform_count`, `source_count`, `components jsonb` (each score component + weight) |
| `topic_platform_stats` | `topic_id`, `platform_id`, `observed_at`, `item_count`, `velocity_z`, `first_seen_at` |
| `genre_observations` | `genre_id`, `observed_at`, `popularity_score`, `stage_mix jsonb` |
| `item_scores` | `item_id`, `computed_at`, `velocity`, `velocity_z`, `acceleration`, `engagement_rate`, `score`, `stage`, `confidence`, `components jsonb` |
| `creator_scores` | `creator_id`, `computed_at`, `growth_rate`, `growth_z`, `avg_engagement`, `score` |
| `scoring_settings` | `key`, `value jsonb` (weights, thresholds, half-life) |

Topics and observations are never deleted when a trend goes quiet; they become `dormant`.

## Data quality
| Table | Key columns |
|---|---|
| `data_quality_flags` | `id`, `entity_type`, `entity_id`, `observation_id null`, `flag` ('duplicate','missing_timestamp','metric_regression','implausible_jump','stale','provider_conflict','suspicious_engagement'), `severity`, `detail jsonb`, `created_at`, `resolved_at` |
| `provider_conflicts` | `item_id`, `metric`, `provider_a`, `value_a`, `provider_b`, `value_b`, `observed_at` (both originals preserved) |

## AI
| Table | Key columns |
|---|---|
| `ai_jobs` | `id`, `kind` ('classify','cluster_confirm','explain_topic','ideas','creator_insight','reliability'), `entity_type`, `entity_id`, `input_hash`, `status`, `model`, `priority`, `created_at`, `finished_at`, `error` |
| `ai_results` | `job_id`, `input_hash`, `model`, `output jsonb` (facts / interpretation / prediction sections), `evidence jsonb` (observation IDs), `input_tokens`, `output_tokens`, `cost_usd`, `created_at` |

## Own accounts (Performance)
| Table | Key columns |
|---|---|
| `connected_accounts` | `id`, `platform_id`, `external_id`, `handle`, `scopes text[]`, `vault_secret_id`, `status`, `connected_at`, `last_sync_at` |
| `own_account_observations` | `account_id`, `observed_at`, `followers`, `views`, `likes`, `comments`, `shares`, `reach`, `extra jsonb` |
| `own_content_observations` | `account_id`, `item_id`, `observed_at`, metric columns, `extra jsonb` |
| `own_audience_snapshots` | `account_id`, `observed_at`, `dimension` ('country','age','gender'), `breakdown jsonb` |

## Budget, jobs, notifications, user data
| Table | Key columns |
|---|---|
| `budget_limits` | `scope` ('total' or provider id), `monthly_cap_usd`, `warn_pcts int[]`, `hard bool` |
| `api_usage` | `id`, `provider`, `endpoint`, `units`, `est_cost_usd`, `actual_cost_usd`, `status` ('reserved','charged','blocked','failed'), `job_run_id`, `created_at` |
| `job_runs` | `id`, `job`, `platform_id`, `started_at`, `finished_at`, `status`, `items_in`, `items_new`, `error`, `next_run_at` |
| `app_state` | `key`, `value jsonb` (e.g. `monitoring_enabled`) |
| `alerts` | `id`, `rule`, `entity_type`, `entity_id`, `importance`, `title`, `body`, `dedupe_key`, `created_at`, `read_at`, `delivered_at` |
| `notification_rules` | `id`, `kind`, `filters jsonb` (genres, platforms, stages, min importance), `enabled`, `quiet_hours` |
| `saved_items` | `id`, `entity_type`, `entity_id`, `note`, `tags text[]`, `created_at` |
| `saved_filters` | `id`, `name`, `view`, `filters jsonb`, `is_default` |
| `watchlist_terms` | `id`, `term`, `platforms text[]`, `genre_id` (drives targeted X / Threads / Instagram hashtag queries) |

## Retention (fits the 500 MB free tier)
| Data | Raw observations kept | Aggregates kept |
|---|---|---|
| YouTube non-owned stats | 30 days (policy), then deleted with roll-ups | none beyond 30 days unless compliance audit approved |
| YouTube text (titles, descriptions) | refreshed or deleted every 30 days | — |
| Other platforms | 30 days raw | hourly 90 days, daily indefinitely |
| Topics, topic/genre observations | indefinitely | — |
| Own-account data | indefinitely (authorized; re-check authorization every 30 days for YouTube) | — |

Estimated size at default schedules: ~150–250 MB steady state. A storage meter and alerts guard the limit.

## Local SQLite (desktop cache)
`view_cache(key, payload, fetched_at, stale_after)`, `saved_items_local`, `settings`, `ui_state` (last route, panel sizes, filters), `pending_actions` (queued while offline). Cache is disposable; Supabase is the source of truth.
