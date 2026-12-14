-- Tracked accounts and Highlights (Jackson, 2026-12-14).
--
--   tracked_accounts  Public YouTube or Twitch channels the owner adds by handle, URL or id. The collect-tracked
--                     Edge Function (every 3 h) resolves each one, saves its latest videos / VODs / clips / live
--                     stream as normal content items, and records YouTube subscriber counts. Max 25 accounts.
--   highlights        Timestamps of the most popular moments inside a stream or video, from Twitch clip offsets
--                     and from timestamps quoted in top YouTube comments. Written by collect-tracked (Twitch) and
--                     collect-highlights (every 6 h). Rebuilt per item and source on each check.
--   highlight_checks  When each item was last checked, so quota isn't spent twice on the same video.
--
-- The viewer (000021) can read all three; only the owner can add or remove tracked accounts.

create table public.tracked_accounts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id) check (platform_id in ('youtube', 'twitch')),
  -- Canonical form of what was typed: "@handle" (lower case), "UC…" channel id, or a Twitch login.
  input text not null check (char_length(input) between 3 and 120),
  creator_id uuid references public.creators (id) on delete set null,
  external_id text,
  handle text,
  display_name text,
  profile_url text check (profile_url is null or profile_url ~ '^https://'),
  avatar_url text check (avatar_url is null or avatar_url ~ '^https://'),
  status text not null default 'pending' check (status in ('pending', 'active', 'not_found', 'error')),
  error text,
  added_at timestamptz not null default now(),
  last_checked_at timestamptz,
  unique (owner_id, platform_id, input)
);

-- Keep quota use predictable: at most 25 tracked accounts (≈ 600 YouTube units a day at 3-hourly checks).
create or replace function app.tracked_accounts_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.tracked_accounts where owner_id = new.owner_id) >= 25 then
    raise exception 'You can track up to 25 accounts. Remove one first.' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function app.tracked_accounts_limit from public, anon, authenticated;
create trigger tracked_accounts_limit before insert on public.tracked_accounts
  for each row execute function app.tracked_accounts_limit();

create table public.highlights (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  source text not null check (source in ('twitch_clips', 'youtube_comments')),
  rank smallint not null check (rank between 1 and 10),
  start_s integer not null check (start_s >= 0),
  end_s integer check (end_s is null or end_s >= start_s),
  label text check (label is null or char_length(label) <= 300),
  score numeric not null check (score >= 0),
  mentions integer not null check (mentions >= 1),
  views bigint check (views is null or views >= 0),
  url text not null check (url ~ '^https://'),
  estimated boolean not null default false,
  computed_at timestamptz not null default now(),
  unique (item_id, source, rank)
);
create index highlights_item on public.highlights (item_id);
create index highlights_computed on public.highlights (computed_at desc);

create table public.highlight_checks (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  source text not null check (source in ('twitch_clips', 'youtube_comments')),
  checked_at timestamptz not null default now(),
  status text not null check (status in ('found', 'none', 'unavailable', 'error')),
  primary key (item_id, source)
);

alter table public.tracked_accounts enable row level security;
alter table public.tracked_accounts force row level security;
alter table public.highlights enable row level security;
alter table public.highlights force row level security;
alter table public.highlight_checks enable row level security;
alter table public.highlight_checks force row level security;
set client_min_messages = warning;
select app.share_with_viewer('tracked_accounts');
select app.share_with_viewer('highlights');
select app.share_with_viewer('highlight_checks');

-- Explicit grants (hosted Supabase gives API roles nothing by default). The app only writes tracked_accounts.
grant select, insert, update, delete on public.tracked_accounts, public.highlights, public.highlight_checks to service_role;
grant usage, select on all sequences in schema public to service_role;
grant select, insert, update, delete on public.tracked_accounts to authenticated;
grant select on public.highlights, public.highlight_checks to authenticated;
revoke insert, update, delete on public.highlights, public.highlight_checks from authenticated;
revoke all on public.tracked_accounts, public.highlights, public.highlight_checks from anon;

-- ---------------------------------------------------------------- read views (security_invoker: RLS applies)
create or replace view public.v_tracked_accounts with (security_invoker = true) as
select t.id, t.platform_id, t.input, t.status, t.error, t.added_at, t.last_checked_at, t.creator_id, t.external_id,
       coalesce(t.display_name, c.display_name) as display_name,
       coalesce(t.handle, c.handle) as handle,
       coalesce(t.profile_url, c.profile_url) as profile_url,
       coalesce(t.avatar_url, c.avatar_url) as avatar_url,
       o.followers, o.total_views, o.video_count, o.observed_at as stats_observed_at,
       (select count(*) from public.content_items i where i.creator_id = t.creator_id) as items,
       (select count(*) from public.highlights h join public.content_items i on i.id = h.item_id
         where i.creator_id = t.creator_id) as highlights,
       exists (select 1 from public.content_items i where i.creator_id = t.creator_id and i.content_type = 'livestream'
                 and i.last_seen_at > now() - interval '4 hours'
                 and i.last_seen_at = (select max(i2.last_seen_at) from public.content_items i2 where i2.creator_id = t.creator_id)) as live_now
  from public.tracked_accounts t
  left join public.creators c on c.id = t.creator_id
  left join lateral (select followers, total_views, video_count, observed_at from public.creator_observations
                      where creator_id = t.creator_id order by observed_at desc limit 1) o on true;

create or replace view public.v_tracked_items with (security_invoker = true) as
select t.id as tracked_id, i.id as item_id, i.platform_id, i.content_type, i.title, i.url, i.thumbnail_url, i.published_at,
       i.duration_s, i.last_seen_at, o.views, o.likes, o.comments, o.live_viewers, o.observed_at,
       (select count(*) from public.highlights h where h.item_id = i.id) as highlight_count
  from public.tracked_accounts t
  join public.content_items i on i.creator_id = t.creator_id
  left join lateral (select views, likes, comments, live_viewers, observed_at from public.content_observations
                      where item_id = i.id order by observed_at desc limit 1) o on true;

create or replace view public.v_highlights with (security_invoker = true) as
select h.id, h.item_id, h.source, h.rank, h.start_s, h.end_s, h.label, h.score, h.mentions, h.views, h.url, h.estimated,
       h.computed_at, i.platform_id, i.content_type, i.title as item_title, i.url as item_url, i.published_at, i.duration_s,
       i.creator_id, c.display_name as creator_name,
       exists (select 1 from public.tracked_accounts t where t.creator_id = i.creator_id) as tracked
  from public.highlights h
  join public.content_items i on i.id = h.item_id
  left join public.creators c on c.id = i.creator_id;

grant select on public.v_tracked_accounts, public.v_tracked_items, public.v_highlights to authenticated;
revoke all on public.v_tracked_accounts, public.v_tracked_items, public.v_highlights from anon;

-- ---------------------------------------------------------------- schedules
select cron.schedule('collect-tracked', '31 */3 * * *', $$select app.invoke_function('collect-tracked')$$);
select cron.schedule('collect-highlights', '50 */6 * * *', $$select app.invoke_function('collect-highlights')$$);

-- Highlights of other people's YouTube videos come from YouTube data: keep them at most 30 days like the stats.
create or replace function app.highlight_retention() returns void
language sql security definer set search_path = '' as $$
  delete from public.highlights where computed_at < now() - interval '30 days';
  delete from public.highlight_checks where checked_at < now() - interval '30 days';
$$;
revoke all on function app.highlight_retention from public, anon, authenticated;
select cron.schedule('highlight-retention', '50 8 * * *', $$select app.highlight_retention()$$);

-- ---------------------------------------------------------------- data quality
-- Same function as 000019, now also watching collect-tracked (3 h) and collect-highlights (6 h).
create or replace function app.check_data_quality() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_now timestamptz := now();
  v_new int := 0;
  v_n int;
  v_resolved int := 0;
begin
  if v_owner is null then return jsonb_build_object('skipped', true); end if;
  drop table if exists _expect, _health, _bad, _obs; -- safe to call twice in one transaction

  create temp table _expect (job text primary key, every_minutes int) on commit drop;
  -- Expected intervals follow the schedule chosen in Settings (app_state 'collection_schedule', migration 000018).
  insert into _expect
  select j, coalesce((select (value->>j)::int from public.app_state where owner_id = v_owner and key = 'collection_schedule'), d)
    from (values ('collect-youtube', 180), ('collect-twitch', 60), ('collect-own', 360), ('collect-tracked', 180), ('collect-highlights', 360)) v(j, d);

  -- Collector health. Jobs that never ran (e.g. a platform not set up) are not flagged.
  create temp table _health on commit drop as
  select e.job, e.every_minutes,
         (select max(started_at) from public.job_runs r where r.job = e.job
             and r.status in ('succeeded', 'partial', 'skipped_paused', 'skipped_budget')) as last_good,
         (select max(started_at) from public.job_runs r where r.job = e.job) as last_any,
         (select bool_and(status = 'failed') and count(*) = 3 from
            (select status from public.job_runs r where r.job = e.job and r.status <> 'running'
              order by started_at desc limit 3) x) as failing
    from _expect e;

  create temp table _bad on commit drop as
  select job as entity, case
           when failing then 'last 3 runs failed'
           when coalesce(last_good, '-infinity') < v_now - make_interval(mins => (every_minutes * 2.5)::int) then 'no successful run recently'
         end as reason,
         case when coalesce(last_good, '-infinity') < v_now - make_interval(mins => every_minutes * 6) then 'critical' else 'warning' end as severity,
         last_good, last_any
    from _health where last_any is not null;
  delete from _bad where reason is null;

  -- SQL jobs scheduled with pg_cron: flag when the latest run failed.
  insert into _bad (entity, reason, severity, last_good, last_any)
  select 'cron:' || j.jobname, 'latest run failed: ' || left(coalesce(d.return_message, ''), 200), 'warning', null, d.start_time
    from cron.job j
    join lateral (select status, return_message, start_time from cron.job_run_details where jobid = j.jobid
                   order by start_time desc limit 1) d on true
   where j.jobname in ('compute-trends', 'compute-creators', 'rollup-retention', 'own-retention', 'data-quality', 'highlight-retention')
     and d.status = 'failed';

  insert into public.data_quality_flags (owner_id, entity_type, entity_id, flag, severity, detail)
  select v_owner, 'provider', b.entity, 'stale', b.severity,
         jsonb_build_object('reason', b.reason, 'last_success', b.last_good, 'last_run', b.last_any)
    from _bad b
   where not exists (select 1 from public.data_quality_flags f where f.entity_type = 'provider' and f.entity_id = b.entity
                       and f.flag = 'stale' and f.resolved_at is null);
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  update public.data_quality_flags f set resolved_at = v_now
   where f.entity_type = 'provider' and f.flag = 'stale' and f.resolved_at is null
     and not exists (select 1 from _bad b where b.entity = f.entity_id);
  get diagnostics v_resolved = row_count;

  -- Latest two observations per item seen in the last 6 hours.
  create temp table _obs on commit drop as
  select item_id, max(views) filter (where rn = 1) as v1, max(views) filter (where rn = 2) as v2,
         max(likes) filter (where rn = 1) as l1,
         max(observed_at) filter (where rn = 1) as t1, max(observed_at) filter (where rn = 2) as t2
    from (select item_id, views, likes, observed_at,
                 row_number() over (partition by item_id order by observed_at desc) as rn
            from public.content_observations where observed_at > v_now - interval '12 hours') o
   where rn <= 2 group by item_id;

  insert into public.data_quality_flags (owner_id, entity_type, entity_id, flag, severity, detail)
  select v_owner, 'item', item_id::text, 'implausible_jump', 'warning',
         jsonb_build_object('previous', v2, 'latest', v1, 'from', t2, 'to', t1)
    from _obs
   where v2 >= 1000 and v1 > v2 * 50 and t1 - t2 <= interval '6 hours' and t1 > v_now - interval '6 hours'
     and not exists (select 1 from public.data_quality_flags f where f.entity_id = _obs.item_id::text
                       and f.flag = 'implausible_jump' and f.created_at > v_now - interval '24 hours');
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  insert into public.data_quality_flags (owner_id, entity_type, entity_id, flag, severity, detail)
  select v_owner, 'item', item_id::text, 'suspicious_engagement', 'info', jsonb_build_object('views', v1, 'likes', l1, 'at', t1)
    from _obs
   where v1 is not null and l1 is not null and l1 > v1 and t1 > v_now - interval '6 hours'
     and not exists (select 1 from public.data_quality_flags f where f.entity_id = _obs.item_id::text
                       and f.flag = 'suspicious_engagement' and f.created_at > v_now - interval '24 hours');
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- Keep the table small: drop resolved flags after 30 days and item flags after 14.
  delete from public.data_quality_flags where owner_id = v_owner
     and ((resolved_at is not null and resolved_at < v_now - interval '30 days')
       or (entity_type = 'item' and created_at < v_now - interval '14 days'));

  return jsonb_build_object('new_flags', v_new, 'resolved', v_resolved);
end;
$$;
revoke all on function app.check_data_quality from public, anon, authenticated;
