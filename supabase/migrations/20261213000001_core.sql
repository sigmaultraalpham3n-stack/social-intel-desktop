-- Core schema for Social Intel. Single owner; every table is protected by RLS (owner only).
-- Source metrics are stored exactly as returned; NULL means "not provided by the source".

create extension if not exists vector with schema extensions;
create extension if not exists pg_trgm with schema extensions;

create schema if not exists app;

-- ---------------------------------------------------------------- owner
-- Exactly one owner row. Server-side jobs (service role, no auth.uid()) stamp rows with this id.
create table app.owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table app.owner enable row level security;

create or replace function app.owner_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid(), (select user_id from app.owner where singleton));
$$;

-- ---------------------------------------------------------------- reference data
create table public.platforms (
  id text primary key check (id in ('youtube','twitch','x','threads','instagram','facebook','pinterest','tiktok','reddit')),
  display_name text not null,
  enabled boolean not null default false
);

create table public.content_types (
  id text primary key check (id in ('video','post','reel','short','image','hashtag','sound','audio','comment','discussion','livestream','vod'))
);

create table public.genres (
  id serial primary key,
  slug text not null unique,
  name text not null,
  parent_id int references public.genres (id),
  is_custom boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.platform_capabilities (
  platform_id text not null references public.platforms (id),
  capability text not null,
  status text not null check (status in ('available','needs_approval','unavailable','paid')),
  note text,
  checked_at timestamptz not null default now(),
  primary key (platform_id, capability)
);

-- ---------------------------------------------------------------- creators & content
create table public.creators (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  external_id text not null,
  handle text,
  display_name text,
  profile_url text,
  avatar_url text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (owner_id, platform_id, external_id)
);

create table public.creator_observations (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  creator_id uuid not null references public.creators (id) on delete cascade,
  observed_at timestamptz not null,
  followers bigint,
  total_views bigint,
  video_count bigint,
  source_provider text not null,
  source_endpoint text not null
);
create index creator_observations_creator_time on public.creator_observations (creator_id, observed_at desc);

create table public.content_items (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  content_type text not null references public.content_types (id),
  external_id text not null,
  url text not null check (url ~ '^https?://'),
  title text,
  description text,
  thumbnail_url text,
  creator_id uuid references public.creators (id) on delete set null,
  published_at timestamptz,
  duration_s integer,
  language text,
  region text,
  content_hash text,
  retention_class text not null default 'standard' check (retention_class in ('standard','youtube_30d','own')),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (owner_id, platform_id, external_id)
);
create index content_items_platform_type on public.content_items (platform_id, content_type, last_seen_at desc);

create table public.content_observations (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  observed_at timestamptz not null,
  views bigint,
  likes bigint,
  comments bigint,
  shares bigint,
  saves bigint,
  live_viewers bigint,
  rank_position integer,
  source_provider text not null,
  source_endpoint text not null,
  check (coalesce(views, 0) >= 0 and coalesce(likes, 0) >= 0 and coalesce(comments, 0) >= 0
         and coalesce(shares, 0) >= 0 and coalesce(saves, 0) >= 0 and coalesce(live_viewers, 0) >= 0)
);
create index content_observations_item_time on public.content_observations (item_id, observed_at desc);
create index content_observations_time_brin on public.content_observations using brin (observed_at);

create table public.content_observations_daily (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  day date not null,
  views_last bigint, likes_last bigint, comments_last bigint, shares_last bigint, saves_last bigint,
  live_viewers_max bigint,
  n_obs integer not null,
  primary key (item_id, day)
);

create table public.hashtags (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  tag text not null,
  unique (owner_id, platform_id, tag)
);

create table public.sounds (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  external_id text not null,
  title text,
  artist text,
  url text,
  unique (owner_id, platform_id, external_id)
);

create table public.item_hashtags (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  hashtag_id bigint not null references public.hashtags (id) on delete cascade,
  primary key (item_id, hashtag_id)
);

create table public.item_sounds (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  sound_id bigint not null references public.sounds (id) on delete cascade,
  primary key (item_id, sound_id)
);

create table public.item_genres (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  genre_id int not null references public.genres (id) on delete cascade,
  confidence real not null check (confidence between 0 and 1),
  method text not null check (method in ('ai','rule','user')),
  primary key (item_id, genre_id)
);

create table public.item_embeddings (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid primary key references public.content_items (id) on delete cascade,
  embedding extensions.vector(384) not null,
  model text not null,
  created_at timestamptz not null default now()
);
create index item_embeddings_hnsw on public.item_embeddings using hnsw (embedding extensions.vector_cosine_ops);
