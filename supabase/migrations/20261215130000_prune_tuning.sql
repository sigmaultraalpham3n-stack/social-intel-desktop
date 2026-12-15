-- Pruning tuned to the measured database (2026-12-15: 147 MB, of which item_scores 71 MB and creator_scores 32 MB).
--  * creator_scores: only the latest run is ever read, but 14 days were kept (88k rows). Now 2 days (1 when tight).
--  * item_scores: hourly history kept 12 h (was 24 h) before thinning to one per item per day, since the wide scan
--    scores many more items each hour.
--  * prune-storage runs hourly (after compute-trends and compute-creators) instead of every 6 h, so growth between
--    runs stays small.
--  * Index for the "latest creator scoring run" lookups (max(computed_at) scanned the whole table).
create index if not exists creator_scores_time on public.creator_scores (computed_at desc);

create or replace function app.prune_storage() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_mb numeric := pg_database_size(current_database()) / 1048576.0;
  v_tight boolean := v_mb >= 350;
  -- Hourly scores are kept 12 h (6 h when tight); then one per item per day, only on days it scored 40+ (55+ when tight).
  v_score_cut timestamptz := now() - case when v_tight then interval '6 hours' else interval '12 hours' end;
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
  -- Creator scores: only the latest run is ever read; keep 2 days (1 when tight).
  delete from public.creator_scores where computed_at < now() - case when v_tight then interval '1 day' else interval '2 days' end;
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
select cron.schedule('prune-storage', '55 * * * *', $$select app.prune_storage()$$);
