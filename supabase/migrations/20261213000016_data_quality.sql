-- Data-quality checks (hourly at :50). Flags only; nothing is deleted or rewritten.
--  * stale collectors: a collector whose last good run (succeeded / partial / paused on purpose) is older than
--    2.5x its schedule, or whose last 3 runs all failed. Resolved automatically once it is healthy again.
--  * failed SQL jobs (trend engine, creator scores, retention): latest pg_cron run failed.
--  * implausible jumps: latest views > 50x the previous observation (previous >= 1,000) within 6 hours.
--  * suspicious engagement: likes greater than views in the latest observation.
-- The app reads open flags through v_data_quality.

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
    from (values ('collect-youtube', 180), ('collect-twitch', 60), ('collect-own', 360)) v(j, d);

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
   where j.jobname in ('compute-trends', 'compute-creators', 'rollup-retention', 'own-retention', 'data-quality')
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

-- Open flags for the app (Status tab). Item flags carry the item title so they are readable.
create or replace view public.v_data_quality with (security_invoker = true) as
select f.id, f.entity_type, f.entity_id, f.flag, f.severity, f.detail, f.created_at,
       i.title as item_title, i.platform_id as item_platform, i.url as item_url
  from public.data_quality_flags f
  left join public.content_items i on f.entity_type = 'item' and i.id::text = f.entity_id
 where f.resolved_at is null and f.created_at > now() - interval '7 days';
grant select on public.v_data_quality to authenticated;
revoke all on public.v_data_quality from anon;

select cron.schedule('data-quality', '50 * * * *', $$select app.check_data_quality()$$);
