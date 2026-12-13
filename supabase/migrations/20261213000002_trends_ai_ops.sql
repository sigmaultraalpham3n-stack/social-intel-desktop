-- Trends, data quality, AI, own accounts, budget, jobs, notifications and user data.

-- ---------------------------------------------------------------- trends
create table public.topics (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  label text not null,
  summary text,
  status text not null default 'active' check (status in ('active','dormant')),
  first_observed_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  centroid extensions.vector(384)
);

create table public.topic_items (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  similarity real,
  method text not null check (method in ('embedding','ai','user','hashtag')),
  added_at timestamptz not null default now(),
  primary key (topic_id, item_id)
);

create table public.topic_observations (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  observed_at timestamptz not null default now(),
  score double precision not null,
  stage text not null check (stage in ('established','emerging','early')),
  confidence text not null check (confidence in ('high','moderate','low','insufficient')),
  platform_count integer not null,
  source_count integer not null,
  components jsonb not null
);
create index topic_observations_topic_time on public.topic_observations (topic_id, observed_at desc);

create table public.topic_platform_stats (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  observed_at timestamptz not null default now(),
  item_count integer not null,
  velocity_z double precision,
  first_seen_at timestamptz not null,
  primary key (topic_id, platform_id, observed_at)
);

create table public.genre_observations (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  genre_id int not null references public.genres (id) on delete cascade,
  observed_at timestamptz not null default now(),
  popularity_score double precision not null,
  stage_mix jsonb not null default '{}'
);
create index genre_observations_genre_time on public.genre_observations (genre_id, observed_at desc);

create table public.item_scores (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  computed_at timestamptz not null default now(),
  velocity double precision,
  velocity_z double precision,
  acceleration double precision,
  engagement_rate double precision,
  score double precision not null,
  stage text check (stage in ('established','emerging','early')),
  confidence text not null check (confidence in ('high','moderate','low','insufficient')),
  components jsonb not null
);
create index item_scores_item_time on public.item_scores (item_id, computed_at desc);

create table public.creator_scores (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  creator_id uuid not null references public.creators (id) on delete cascade,
  computed_at timestamptz not null default now(),
  growth_rate double precision,
  growth_z double precision,
  avg_engagement double precision,
  score double precision not null,
  components jsonb not null
);

create table public.scoring_settings (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

-- ---------------------------------------------------------------- data quality
create table public.data_quality_flags (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('item','creator','topic','observation','provider')),
  entity_id text not null,
  flag text not null check (flag in ('duplicate','missing_timestamp','metric_regression','implausible_jump','stale','provider_conflict','suspicious_engagement')),
  severity text not null check (severity in ('info','warning','critical')),
  detail jsonb not null default '{}',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index data_quality_flags_entity on public.data_quality_flags (entity_type, entity_id);

-- ---------------------------------------------------------------- AI
create table public.ai_jobs (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('classify','cluster_confirm','explain_topic','ideas','creator_insight','reliability','digest')),
  entity_type text not null,
  entity_id text not null,
  input_hash text not null,
  status text not null default 'queued' check (status in ('queued','running','done','failed','skipped_budget','cached')),
  model text,
  priority smallint not null default 5,
  error text,
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index ai_jobs_status on public.ai_jobs (status, priority, created_at);

create table public.ai_results (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  job_id bigint references public.ai_jobs (id) on delete set null,
  kind text not null,
  input_hash text not null,
  model text not null,
  output jsonb not null,
  evidence jsonb not null,
  input_tokens integer not null,
  output_tokens integer not null,
  cost_usd numeric(12,6) not null,
  created_at timestamptz not null default now(),
  unique (owner_id, kind, input_hash, model)
);

-- ---------------------------------------------------------------- own accounts
create table public.connected_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  external_id text not null,
  handle text,
  scopes text[] not null default '{}',
  vault_secret_name text,           -- name of the Vault secret holding tokens; tokens never live in this table
  status text not null default 'active' check (status in ('active','expired','revoked','error')),
  connected_at timestamptz not null default now(),
  authorization_checked_at timestamptz,
  last_sync_at timestamptz,
  unique (owner_id, platform_id, external_id)
);

create table public.own_account_observations (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  account_id uuid not null references public.connected_accounts (id) on delete cascade,
  observed_at timestamptz not null,
  followers bigint, views bigint, likes bigint, comments bigint, shares bigint, reach bigint,
  extra jsonb not null default '{}'
);

create table public.own_content_observations (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  account_id uuid not null references public.connected_accounts (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  observed_at timestamptz not null,
  views bigint, likes bigint, comments bigint, shares bigint, saves bigint, reach bigint, watch_time_s bigint,
  extra jsonb not null default '{}'
);

create table public.own_audience_snapshots (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  account_id uuid not null references public.connected_accounts (id) on delete cascade,
  observed_at timestamptz not null,
  dimension text not null check (dimension in ('country','city','age','gender','age_gender','language')),
  breakdown jsonb not null
);

-- ---------------------------------------------------------------- jobs, alerts, user data
create table public.job_runs (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  job text not null,
  platform_id text references public.platforms (id),
  trigger text not null default 'schedule' check (trigger in ('schedule','manual','startup','retry')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','succeeded','failed','skipped_paused','skipped_budget','partial')),
  items_in integer not null default 0,
  items_new integer not null default 0,
  error text,
  next_run_at timestamptz
);
create index job_runs_job_time on public.job_runs (job, started_at desc);

create table public.app_state (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

create table public.notification_rules (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('new_emerging','rapid_growth','creator_growth','cross_platform','ai_discovery','saved_topic','genre_change')),
  filters jsonb not null default '{}',
  min_importance smallint not null default 2 check (min_importance between 1 and 3),
  enabled boolean not null default true,
  quiet_hours jsonb
);

create table public.alerts (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  rule_kind text not null,
  entity_type text not null,
  entity_id text not null,
  importance smallint not null check (importance between 1 and 3),
  title text not null,
  body text not null,
  dedupe_key text not null,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  read_at timestamptz
);
-- One alert per dedupe key per UTC day.
create unique index alerts_dedupe_daily on public.alerts (owner_id, dedupe_key, ((created_at at time zone 'utc')::date));

create table public.saved_items (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  entity_type text not null check (entity_type in ('item','topic','creator','hashtag','sound','ai_result')),
  entity_id text not null,
  note text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  unique (owner_id, entity_type, entity_id)
);

create table public.saved_filters (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  name text not null,
  view text not null,
  filters jsonb not null,
  is_default boolean not null default false,
  unique (owner_id, view, name)
);

create table public.watchlist_terms (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  term text not null check (length(term) between 1 and 200),
  platforms text[] not null default '{}',
  genre_id int references public.genres (id),
  enabled boolean not null default true,
  unique (owner_id, term)
);
