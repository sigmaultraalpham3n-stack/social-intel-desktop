-- Scan much more content (2026-12-15) and keep the database under the free plan's 500 MB.
--  * youtube_channel_pool: channels whose free upload feeds collect-youtube-feeds reads (service role only).
--  * svc_* helpers the collectors call; svc_scan_guard() reports database size and YouTube quota used.
--  * New schedule collect-youtube-feeds (every 30 min); collect-youtube default every 2 h (only when nobody picked one).
--  * app.prune_storage() every 6 h: thins old score history and raw snapshots, removes old low-scoring items. It never
--    removes saved items, items of tracked accounts or your own videos. Tighter limits apply above 350 MB.
--  * public.storage_report(): database size and biggest tables, for the owner and co-owners.

-- ---------------------------------------------------------------- channel pool
create table public.youtube_channel_pool (
  channel_id text primary key check (channel_id ~ '^UC[A-Za-z0-9_-]{22}$'),
  source text not null check (source in ('chart', 'featured', 'tracked')),
  country text,
  subscribers bigint,
  country_checked_at timestamptz,
  sections_checked_at timestamptz,
  feed_polled_at timestamptz,
  last_upload_at timestamptz,
  added_at timestamptz not null default now(),
  -- US / Canada, or a channel that doesn't say (its videos then need English evidence, see language.ts).
  na_ok boolean generated always as (country_checked_at is not null and (country is null or country in ('US', 'CA'))) stored
);
create index youtube_channel_pool_due on public.youtube_channel_pool (feed_polled_at nulls first) where na_ok;
create index youtube_channel_pool_unchecked on public.youtube_channel_pool (country_checked_at nulls first);
alter table public.youtube_channel_pool enable row level security;
alter table public.youtube_channel_pool force row level security;
revoke all on public.youtube_channel_pool from anon, authenticated;
grant select, insert, update, delete on public.youtube_channel_pool to service_role;

-- Indexes the pruning needs.
create index if not exists content_items_last_seen on public.content_items (last_seen_at);
create index if not exists item_scores_time_brin on public.item_scores using brin (computed_at);
create index if not exists tracked_accounts_creator on public.tracked_accounts (creator_id) where creator_id is not null;

-- ---------------------------------------------------------------- collector helpers (service role only)
create or replace function public.svc_scan_guard() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'db_mb', round(pg_database_size(current_database()) / 1048576.0),
    'youtube_units_24h', coalesce((select sum(units) from public.api_usage
                                    where provider = 'youtube' and status <> 'blocked' and created_at > now() - interval '24 hours'), 0),
    'pool_size', (select count(*) from public.youtube_channel_pool));
$$;

-- Channels of recent chart videos and tracked YouTube accounts join the pool.
create or replace function public.svc_pool_seed() returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int; v_room int := 15000 - (select count(*) from public.youtube_channel_pool);
begin
  if v_room <= 0 then return 0; end if;
  insert into public.youtube_channel_pool (channel_id, source)
  select external_id, src from (
    select distinct on (c.external_id) c.external_id,
           case when exists (select 1 from public.tracked_accounts t where t.creator_id = c.id) then 'tracked' else 'chart' end as src
      from public.creators c
     where c.platform_id = 'youtube' and c.last_seen_at > now() - interval '3 days'
       and c.external_id ~ '^UC[A-Za-z0-9_-]{22}$'
  ) x
  limit v_room
  on conflict (channel_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

create or replace function public.svc_pool_add(p_ids text[], p_source text) returns int
language plpgsql security definer set search_path = '' as $$
declare v_n int; v_room int := 15000 - (select count(*) from public.youtube_channel_pool);
begin
  if v_room <= 0 then return 0; end if;
  insert into public.youtube_channel_pool (channel_id, source)
  select distinct id, p_source from unnest(p_ids) id where id ~ '^UC[A-Za-z0-9_-]{22}$' limit v_room
  on conflict (channel_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Channels whose country is unknown or more than 30 days old (YouTube's 30-day refresh rule).
create or replace function public.svc_pool_unknown(p_limit int) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(channel_id), '{}') from (
    select channel_id from public.youtube_channel_pool
     where country_checked_at is null or country_checked_at < now() - interval '30 days'
     order by country_checked_at nulls first limit greatest(0, least(p_limit, 2000))) x;
$$;

-- Results of a country check. Channels YouTube no longer returns are removed; so are channels outside the US / Canada.
create or replace function public.svc_pool_set_countries(p_rows jsonb, p_missing text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.youtube_channel_pool p
     set country = nullif(upper(r->>'country'), ''), subscribers = (r->>'subscribers')::bigint, country_checked_at = now()
    from jsonb_array_elements(coalesce(p_rows, '[]')) r
   where p.channel_id = r->>'id';
  delete from public.youtube_channel_pool where channel_id = any (coalesce(p_missing, '{}'));
  delete from public.youtube_channel_pool where country_checked_at is not null and not na_ok and source <> 'tracked';
end;
$$;

-- Biggest unchecked North American channels: their featured channels are looked up next.
create or replace function public.svc_pool_expand_batch(p_limit int) returns text[]
language plpgsql security definer set search_path = '' as $$
declare v_ids text[];
begin
  select coalesce(array_agg(channel_id), '{}') into v_ids from (
    select channel_id from public.youtube_channel_pool
     where na_ok and sections_checked_at is null
     order by subscribers desc nulls last limit greatest(0, least(p_limit, 50)) for update skip locked) x;
  update public.youtube_channel_pool set sections_checked_at = now() where channel_id = any (v_ids);
  return v_ids;
end;
$$;

-- Channels due for a feed read: busy ones (an upload in the last 7 days) every 2 h, others every 8 h, quiet ones daily.
create or replace function public.svc_pool_feed_batch(p_limit int) returns table (channel_id text, country text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with due as (
    select p.channel_id from public.youtube_channel_pool p
     where p.na_ok and (p.feed_polled_at is null or p.feed_polled_at < now() - case
             when p.last_upload_at > now() - interval '7 days' then interval '2 hours'
             when p.last_upload_at > now() - interval '30 days' or p.last_upload_at is null then interval '8 hours'
             else interval '24 hours' end)
     order by p.feed_polled_at nulls first
     limit greatest(0, least(p_limit, 1000)) for update skip locked
  )
  update public.youtube_channel_pool p set feed_polled_at = now()
    from due where p.channel_id = due.channel_id
  returning p.channel_id, p.country;
end;
$$;

create or replace function public.svc_pool_feed_results(p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.youtube_channel_pool p set last_upload_at = greatest(p.last_upload_at, (r->>'latest')::timestamptz)
    from jsonb_array_elements(coalesce(p_rows, '[]')) r
   where p.channel_id = r->>'id' and r->>'latest' is not null;
  delete from public.youtube_channel_pool p
   using jsonb_array_elements(coalesce(p_rows, '[]')) r
   where p.channel_id = r->>'id' and (r->>'gone')::boolean and p.source <> 'tracked';
end;
$$;

-- Known channel countries as "UC…=US" ("UC…=" when the channel doesn't say), so the chart collector skips those lookups.
create or replace function public.svc_pool_countries() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(channel_id || '=' || coalesce(country, '')), '{}') from public.youtube_channel_pool
   where country_checked_at > now() - interval '30 days';
$$;

revoke all on function public.svc_scan_guard, public.svc_pool_seed, public.svc_pool_add, public.svc_pool_unknown,
  public.svc_pool_set_countries, public.svc_pool_expand_batch, public.svc_pool_feed_batch, public.svc_pool_feed_results,
  public.svc_pool_countries from public, anon, authenticated;
grant execute on function public.svc_scan_guard, public.svc_pool_seed, public.svc_pool_add, public.svc_pool_unknown,
  public.svc_pool_set_countries, public.svc_pool_expand_batch, public.svc_pool_feed_batch, public.svc_pool_feed_results,
  public.svc_pool_countries to service_role;

-- ---------------------------------------------------------------- storage pruning
-- Thins and removes old data so the database stays well under 500 MB however much is scanned.
-- Never touches: saved items, items of tracked accounts, your own videos (retention 'own'), anything seen in the last 2 days.
create or replace function app.prune_storage() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_mb numeric := pg_database_size(current_database()) / 1048576.0;
  v_tight boolean := v_mb >= 350;
  -- Hourly scores are kept 24 h (12 h when tight); then one per item per day, only on days it scored 40+ (55+ when tight).
  v_score_cut timestamptz := now() - case when v_tight then interval '12 hours' else interval '24 hours' end;
  v_score_min numeric := case when v_tight then 55 else 40 end;
  v_score_keep interval := case when v_tight then interval '7 days' else interval '14 days' end;
  -- Raw snapshots: all kept 48 h (36 h when tight, trends use the last 48 h); then the day's last one.
  v_obs_cut timestamptz := now() - case when v_tight then interval '36 hours' else interval '48 hours' end;
  -- Items not seen for 4 days (2 when tight) that never scored 55+ (70+ when tight) go; any item unseen 21 days (10) goes.
  v_item_idle interval := case when v_tight then interval '2 days' else interval '4 days' end;
  v_item_min numeric := case when v_tight then 70 else 55 end;
  v_item_max interval := case when v_tight then interval '10 days' else interval '21 days' end;
  v_scores int := 0; v_obs int := 0; v_items int := 0; v_n int;
begin
  -- 1. Score history.
  delete from public.item_scores s using (
    select id from (
      select id, row_number() over w as rn, max(score) over w as best
        from public.item_scores
       where computed_at < v_score_cut and computed_at > now() - interval '7 days'
      window w as (partition by item_id, (computed_at at time zone 'utc')::date order by computed_at desc
                   rows between unbounded preceding and unbounded following)
    ) x where rn > 1 or best < v_score_min
  ) d where s.id = d.id;
  get diagnostics v_scores = row_count;
  delete from public.item_scores where computed_at < now() - v_score_keep;
  get diagnostics v_n = row_count; v_scores := v_scores + v_n;

  -- 2. Raw snapshots (the nightly roll-up already keeps the day's last values for non-YouTube items).
  delete from public.content_observations o using (
    select id from (
      select id, row_number() over (partition by item_id, (observed_at at time zone 'utc')::date order by observed_at desc) as rn
        from public.content_observations
       where observed_at < v_obs_cut and observed_at > now() - interval '7 days'
    ) x where rn > 1
  ) d where o.id = d.id;
  get diagnostics v_obs = row_count;

  -- 3. Old, low-scoring items (their snapshots, scores, hashtags links and highlights go with them).
  with doomed as (
    select i.id from public.content_items i
     where i.retention_class <> 'own'
       and i.last_seen_at < now() - interval '2 days'
       and (i.last_seen_at < now() - v_item_max
            or (i.last_seen_at < now() - v_item_idle
                and coalesce((select max(s.score) from public.item_scores s where s.item_id = i.id), 0) < v_item_min))
       and not exists (select 1 from public.saved_items sv where sv.entity_type = 'item' and sv.entity_id = i.id::text)
       and not exists (select 1 from public.tracked_accounts t where t.creator_id = i.creator_id)
     limit 50000
  )
  delete from public.content_items i using doomed where i.id = doomed.id;
  get diagnostics v_items = row_count;

  -- 4. Bookkeeping that only grows.
  delete from public.job_runs where started_at < now() - interval '30 days';
  delete from public.api_usage where created_at < now() - interval '100 days';
  delete from public.hashtags h where not exists (select 1 from public.item_hashtags ih where ih.hashtag_id = h.id);
  delete from public.youtube_channel_pool
   where source <> 'tracked' and last_upload_at < now() - interval '90 days';

  if v_owner is not null then
    insert into public.app_state (owner_id, key, value)
    values (v_owner, 'storage', jsonb_build_object('db_mb', round(v_mb), 'tight', v_tight, 'at', now(),
            'removed', jsonb_build_object('scores', v_scores, 'snapshots', v_obs, 'items', v_items)))
    on conflict (owner_id, key) do update set value = excluded.value, updated_at = now();
  end if;
  return jsonb_build_object('db_mb', round(v_mb), 'tight', v_tight, 'scores', v_scores, 'snapshots', v_obs, 'items', v_items);
end;
$$;
revoke all on function app.prune_storage from public, anon, authenticated;
grant execute on function app.prune_storage to service_role;
select cron.schedule('prune-storage', '20 3,9,15,21 * * *', $$select app.prune_storage()$$);

-- Database size and the biggest tables (owner and co-owners). The free plan allows 500 MB.
create or replace function public.storage_report() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select app.is_admin()) then jsonb_build_object(
    'db_mb', round(pg_database_size(current_database()) / 1048576.0, 1),
    'limit_mb', 500,
    'last_prune', (select value from public.app_state where owner_id = (select app.owner_uid()) and key = 'storage'),
    'tables', (select jsonb_agg(t order by t.mb desc) from (
        select c.relname as name, round(pg_total_relation_size(c.oid) / 1048576.0, 1) as mb, c.reltuples::bigint as rows
          from pg_class c join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r'
         order by pg_total_relation_size(c.oid) desc limit 15) t)) end;
$$;
revoke all on function public.storage_report from public, anon;
grant execute on function public.storage_report to authenticated;

-- ---------------------------------------------------------------- schedules
create or replace function app.schedule_options(p_job text) returns int[]
language sql immutable set search_path = '' as $$
  select case p_job
    when 'collect-youtube'       then array[60, 120, 180, 360, 720, 1440]
    when 'collect-youtube-feeds' then array[30, 60, 120, 180]
    when 'collect-twitch'        then array[30, 60, 120, 180, 360]
    when 'collect-own'           then array[180, 360, 720, 1440]
  end;
$$;

-- Each job keeps its own minute so jobs never start together.
create or replace function app.schedule_cron(p_job text, p_minutes int) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_minutes = 30 then format('%s,%s * * * *', m, m + 30)
    when p_minutes = 60 then format('%s * * * *', m)
    when p_minutes < 1440 then format('%s */%s * * *', m, p_minutes / 60)
    else format('%s 8 * * *', m) end
  from (select case p_job when 'collect-youtube' then 7 when 'collect-twitch' then 15 when 'collect-youtube-feeds' then 2 else 23 end as m) x;
$$;

create or replace function public.get_collection_schedules()
returns table (job text, every_minutes int, options int[], cron text)
language sql stable security definer set search_path = '' as $$
  select j.job,
         coalesce((select (s.value->>j.job)::int from public.app_state s
                    where s.owner_id = (select app.owner_uid()) and s.key = 'collection_schedule'), j.def),
         app.schedule_options(j.job),
         (select c.schedule from cron.job c where c.jobname = j.job)
    from (values ('collect-youtube', 120), ('collect-youtube-feeds', 30), ('collect-twitch', 60), ('collect-own', 360)) j(job, def)
   where (select app.is_admin());
$$;

-- New job, and YouTube charts every 2 h unless someone already picked an interval in Settings.
select cron.schedule('collect-youtube-feeds', app.schedule_cron('collect-youtube-feeds', 30), $$select app.invoke_function('collect-youtube-feeds')$$);
do $$
begin
  if not exists (select 1 from public.app_state where key = 'collection_schedule' and value ? 'collect-youtube') then
    perform cron.schedule('collect-youtube', app.schedule_cron('collect-youtube', 120), $q$select app.invoke_function('collect-youtube')$q$);
  end if;
end $$;

-- ---------------------------------------------------------------- data quality
-- Same function as 000022, now also watching collect-youtube-feeds (30 min) and the prune-storage cron job.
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
    from (values ('collect-youtube', 120), ('collect-twitch', 60), ('collect-own', 360), ('collect-tracked', 180), ('collect-highlights', 360),
                  ('collect-youtube-feeds', 30)) v(j, d);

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
   where j.jobname in ('compute-trends', 'compute-creators', 'rollup-retention', 'own-retention', 'data-quality', 'highlight-retention', 'prune-storage')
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
