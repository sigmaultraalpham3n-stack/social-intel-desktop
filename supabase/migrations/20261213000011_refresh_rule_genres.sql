-- Refresh rule-based genres on every trend run (items collected before category_hint existed got the platform default).
create or replace function app.compute_trends() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_now timestamptz := now();
  w jsonb; th jsonb; stop text[];
  v_items int := 0; v_topics int := 0; v_genres int := 0;
begin
  if v_owner is null then return jsonb_build_object('skipped', 'no owner'); end if;
  w  := app.setting(v_owner, 'item_weights', '{"velocity":0.6,"size":0.25,"engagement":0.15}');
  th := app.setting(v_owner, 'stage_thresholds', '{"established_size_pct":0.8,"early_size_pct":0.4,"emerging_z":1.5,"early_z":2.5,"min_group":8}');
  stop := array(select jsonb_array_elements_text(app.setting(v_owner, 'topic_stop_tags',
    '["shorts","short","youtube","youtubeshorts","ytshorts","viral","fyp","foryou","foryoupage","trending","subscribe","new","live","twitch","english","español","deutsch","français","português","italiano","русский","日本語","한국어"]')));

  -- 1. Rule-based genres, refreshed every run so items whose category arrived later get the right genre.
  --    AI or user genres are never touched.
  delete from public.item_genres ig using public.content_items i
   where ig.item_id = i.id and ig.method = 'rule' and i.owner_id = v_owner and i.last_seen_at > v_now - interval '2 days';
  insert into public.item_genres (owner_id, item_id, genre_id, confidence, method)
  select i.owner_id, i.id, g.id, 0.6, 'rule'
    from public.content_items i
    join public.genre_rules r on r.platform_id = i.platform_id
     and r.category = coalesce((select r2.category from public.genre_rules r2
                                 where r2.platform_id = i.platform_id and r2.category = i.category_hint), '*')
    join public.genres g on g.slug = r.genre_slug
   where i.owner_id = v_owner and i.last_seen_at > v_now - interval '2 days'
     and not exists (select 1 from public.item_genres ig where ig.item_id = i.id)
  on conflict do nothing;

  -- 2. Last 3 observations per recently seen item (48 h window).
  create temp table _obs on commit drop as
  select * from (
    select o.item_id, o.observed_at, o.views, o.likes, o.comments, o.shares,
           case when i.content_type = 'livestream' then o.live_viewers else o.views end as m,
           row_number() over (partition by o.item_id order by o.observed_at desc) as rn
      from public.content_observations o
      join public.content_items i on i.id = o.item_id
     where i.owner_id = v_owner and i.last_seen_at > v_now - interval '24 hours'
       and o.observed_at > v_now - interval '48 hours'
  ) x where rn <= 3;

  create temp table _it on commit drop as
  select i.id as item_id, i.platform_id, i.content_type, i.published_at, i.first_seen_at,
         i.content_type = 'livestream' as is_level,
         o1.m as m1, o1.observed_at as t1, o2.m as m2, o2.observed_at as t2, o3.m as m3, o3.observed_at as t3,
         o1.views, o1.likes, o1.comments, o1.shares,
         (select count(*) from public.content_observations c where c.item_id = i.id and c.observed_at > v_now - interval '48 hours') as n_obs,
         null::double precision as velocity, null::text as basis, null::double precision as accel,
         null::double precision as lv, null::double precision as z, null::double precision as size_pct,
         null::double precision as eng, null::double precision as eng_pct, null::int as group_n,
         false as regression
    from public.content_items i
    join _obs o1 on o1.item_id = i.id and o1.rn = 1
    left join _obs o2 on o2.item_id = i.id and o2.rn = 2
    left join _obs o3 on o3.item_id = i.id and o3.rn = 3
   where i.owner_id = v_owner;

  -- Velocity: change per hour between the last two snapshots (>= 20 min apart). Cumulative counters that go down
  -- are a data-quality problem, not a trend: no velocity, flagged. Without two snapshots, non-live items fall back
  -- to lifetime average (total / hours since publish), stored with basis 'lifetime' and lower confidence.
  update _it set regression = true where not is_level and m1 is not null and m2 is not null and m1 < m2;
  update _it set
    velocity = case
      when m1 is not null and m2 is not null and t1 - t2 >= interval '20 minutes' and not regression
        then (m1 - m2) / (extract(epoch from t1 - t2) / 3600.0)
      when not is_level and m2 is null and m1 is not null and published_at is not null and t1 - published_at >= interval '1 hour'
        then m1 / (extract(epoch from t1 - published_at) / 3600.0)
    end,
    basis = case
      when m1 is not null and m2 is not null and t1 - t2 >= interval '20 minutes' and not regression then 'interval'
      when not is_level and m2 is null and m1 is not null and published_at is not null and t1 - published_at >= interval '1 hour' then 'lifetime'
    end,
    accel = case when m3 is not null and m2 is not null and m1 is not null and not regression
                       and t1 - t2 >= interval '20 minutes' and t2 - t3 >= interval '20 minutes'
      then (m1 - m2) / (extract(epoch from t1 - t2) / 3600.0) - (m2 - m3) / (extract(epoch from t2 - t3) / 3600.0) end,
    eng = case when views > 0 and likes is not null then (likes + coalesce(comments, 0) + coalesce(shares, 0))::double precision / views end;
  update _it set lv = sign(velocity) * ln(1 + abs(velocity)) where velocity is not null;

  insert into public.data_quality_flags (owner_id, entity_type, entity_id, flag, severity, detail)
  select v_owner, 'item', item_id::text, 'metric_regression', 'warning', jsonb_build_object('previous', m2, 'latest', m1, 'at', t1)
    from _it where regression
     and not exists (select 1 from public.data_quality_flags f where f.entity_id = _it.item_id::text
                       and f.flag = 'metric_regression' and f.created_at > v_now - interval '24 hours');

  -- Relative velocity: robust z-score within platform + content type + basis (median / MAD).
  with stats as (
    select platform_id, content_type, basis, count(*) as n,
           percentile_cont(0.5) within group (order by lv) as med
      from _it where lv is not null group by 1, 2, 3
  ), mad as (
    select s.platform_id, s.content_type, s.basis, s.n, s.med,
           percentile_cont(0.5) within group (order by abs(t.lv - s.med)) as mad
      from stats s join _it t using (platform_id, content_type, basis)
     where t.lv is not null group by 1, 2, 3, 4, 5
  )
  update _it t set group_n = m.n,
         z = case when m.n >= (th->>'min_group')::int and m.mad > 0 then (t.lv - m.med) / (1.4826 * m.mad) end
    from mad m
   where m.platform_id = t.platform_id and m.content_type = t.content_type and m.basis = t.basis and t.lv is not null;

  -- Size and engagement percentiles within platform + content type.
  with r as (
    select item_id, percent_rank() over (partition by platform_id, content_type order by m1) as p
      from _it where m1 is not null
  ) update _it t set size_pct = r.p from r where r.item_id = t.item_id;
  with r as (
    select item_id, percent_rank() over (partition by platform_id, content_type order by eng) as p
      from _it where eng is not null
  ) update _it t set eng_pct = r.p from r where r.item_id = t.item_id;

  -- 3. Item scores (0-100). Missing components are left out and the remaining weights re-normalised.
  insert into public.item_scores (owner_id, item_id, computed_at, velocity, velocity_z, acceleration, engagement_rate, score, stage, confidence, components)
  select v_owner, item_id, v_now, velocity, z, accel, eng,
         round(((coalesce(vc * wv, 0) + coalesce(sc * ws, 0) + coalesce(ec * we, 0))
               / nullif((case when vc is null then 0 else wv end) + (case when sc is null then 0 else ws end) + (case when ec is null then 0 else we end), 0))::numeric, 1),
         case
           when size_pct >= (th->>'established_size_pct')::float and coalesce(z, 0) >= -0.5 then 'established'
           when size_pct <= (th->>'early_size_pct')::float and z >= (th->>'early_z')::float then 'early'
           when z >= (th->>'emerging_z')::float then 'emerging'
         end,
         case
           when velocity is null then 'insufficient'
           when basis = 'lifetime' or z is null then 'low'
           when n_obs >= 4 then 'high'
           when n_obs = 3 then 'moderate'
           else 'low'
         end,
         jsonb_build_object(
           'basis', basis, 'metric', case when is_level then 'live_viewers' else 'views' end,
           'velocity_component', round(vc::numeric, 1), 'size_component', round(sc::numeric, 1), 'engagement_component', round(ec::numeric, 1),
           'weights', w, 'size_percentile', round(size_pct::numeric, 3), 'group_size', group_n, 'observations_48h', n_obs)
    from (
      select *, case when z is null then null else 100.0 / (1 + exp(-z)) end as vc,
             100.0 * size_pct as sc, 100.0 * eng_pct as ec,
             (w->>'velocity')::float as wv, (w->>'size')::float as ws, (w->>'engagement')::float as we
        from _it
    ) s
   where vc is not null or sc is not null;
  get diagnostics v_items = row_count;

  -- 4. Hashtag topics (single platform). Cross-platform merging uses embeddings + AI later; tag overlap alone never merges platforms.
  create temp table _ts on commit drop as
  select s.item_id, s.score, s.stage, s.confidence, s.velocity, i.creator_id, i.first_seen_at, i.platform_id, h.tag, h.id as hashtag_id
    from public.item_scores s
    join public.content_items i on i.id = s.item_id
    join public.item_hashtags ih on ih.item_id = s.item_id
    join public.hashtags h on h.id = ih.hashtag_id
   where s.owner_id = v_owner and s.computed_at = v_now and h.tag <> all (stop);

  create temp table _tg on commit drop as
  select platform_id, tag, 'hashtag:' || platform_id || ':' || tag as key,
         count(*) as n_items, count(distinct creator_id) as n_creators,
         count(*) filter (where velocity is not null) as n_velocity,
         count(*) filter (where confidence in ('high','moderate')) as n_good,
         avg(case when first_seen_at > v_now - interval '24 hours' then 1.0 else 0.0 end) as fresh_share,
         (select avg(sc) from (select t2.score as sc from _ts t2 where t2.platform_id = t.platform_id and t2.tag = t.tag order by t2.score desc limit 3) top) as top3,
         mode() within group (order by stage) filter (where stage is not null) as stage
    from _ts t group by platform_id, tag
  having count(*) >= 3 and count(distinct creator_id) >= 2;

  insert into public.topics (owner_id, key, label, last_active_at)
  select v_owner, key, '#' || tag, v_now from _tg
  on conflict (owner_id, key) where key is not null do update set last_active_at = excluded.last_active_at, status = 'active';

  insert into public.topic_items (owner_id, topic_id, item_id, method)
  select v_owner, tp.id, t.item_id, 'hashtag'
    from _ts t join _tg g on g.platform_id = t.platform_id and g.tag = t.tag
    join public.topics tp on tp.owner_id = v_owner and tp.key = g.key
  on conflict do nothing;

  insert into public.topic_observations (owner_id, topic_id, observed_at, score, stage, confidence, platform_count, source_count, components)
  select v_owner, tp.id, v_now,
         round((0.6 * g.top3 + 0.25 * least(100, 100 * ln(1 + g.n_creators) / ln(21)) + 0.15 * 100 * g.fresh_share)::numeric, 1),
         g.stage,
         case when g.n_velocity = 0 then 'insufficient'
              when g.n_good >= 3 and g.n_creators >= 3 then 'high'
              when g.n_velocity >= 2 then 'moderate' else 'low' end,
         1, g.n_creators,
         jsonb_build_object('top3_item_score', round(g.top3::numeric, 1),
           'source_diversity', round(least(100, 100 * ln(1 + g.n_creators) / ln(21))::numeric, 1),
           'freshness', round((100 * g.fresh_share)::numeric, 1), 'items', g.n_items,
           'weights', jsonb_build_object('items', 0.6, 'diversity', 0.25, 'freshness', 0.15),
           'cross_platform', 'not yet matched (single-platform hashtag topic)')
    from _tg g join public.topics tp on tp.owner_id = v_owner and tp.key = g.key
   where g.stage is not null;
  get diagnostics v_topics = row_count;

  update public.topics set status = 'dormant'
   where owner_id = v_owner and status = 'active' and last_active_at < v_now - interval '72 hours';

  -- 5. Genre popularity from this run's item scores (drives the genre filter order; never hardcoded).
  insert into public.genre_observations (owner_id, genre_id, observed_at, popularity_score, stage_mix)
  select v_owner, ig.genre_id, v_now, round((sum(s.score) / 100.0)::numeric, 2),
         jsonb_build_object('established', count(*) filter (where s.stage = 'established'),
                            'emerging', count(*) filter (where s.stage = 'emerging'),
                            'early', count(*) filter (where s.stage = 'early'), 'items', count(*))
    from public.item_scores s join public.item_genres ig on ig.item_id = s.item_id
   where s.owner_id = v_owner and s.computed_at = v_now
   group by ig.genre_id;
  get diagnostics v_genres = row_count;

  -- 6. Score history retention.
  delete from public.item_scores where owner_id = v_owner and computed_at < v_now - interval '14 days';
  delete from public.topic_observations where owner_id = v_owner and observed_at < v_now - interval '90 days';
  delete from public.genre_observations where owner_id = v_owner and observed_at < v_now - interval '90 days';

  return jsonb_build_object('items_scored', v_items, 'topics_scored', v_topics, 'genres', v_genres);
end;
$$;
revoke all on function app.compute_trends from public, anon, authenticated;
grant execute on function app.compute_trends to service_role;

-- ---------------------------------------------------------------- read views for the desktop app
-- All views are security_invoker, so the owner's RLS policies apply.

-- Items scored in the most recent trend run, with their latest snapshot and genre.
create or replace view public.v_trending_items with (security_invoker = true) as
with latest_run as (select max(computed_at) as at from public.item_scores)
select s.item_id, i.platform_id, i.content_type, i.title, i.url, i.thumbnail_url, i.published_at, i.duration_s, i.language,
       i.first_seen_at, c.display_name as creator_name, c.profile_url as creator_url, i.creator_id,
       s.score, s.stage, s.confidence, s.velocity, s.velocity_z, s.acceleration, s.engagement_rate, s.components, s.computed_at,
       o.views, o.likes, o.comments, o.live_viewers, o.observed_at as metrics_observed_at,
       g.slug as genre_slug, g.name as genre_name
  from public.item_scores s
  join latest_run lr on s.computed_at = lr.at
  join public.content_items i on i.id = s.item_id
  left join public.creators c on c.id = i.creator_id
  left join lateral (
    select views, likes, comments, live_viewers, observed_at from public.content_observations
     where item_id = s.item_id order by observed_at desc limit 1) o on true
  left join lateral (
    select g2.slug, g2.name from public.item_genres ig join public.genres g2 on g2.id = ig.genre_id
     where ig.item_id = s.item_id order by ig.confidence desc limit 1) g on true;

-- Creators ranked by their best items in the latest run.
create or replace view public.v_rising_creators with (security_invoker = true) as
select creator_id, max(creator_name) as creator_name, max(creator_url) as creator_url, platform_id,
       count(*) as items, round(avg(score)::numeric, 1) as avg_score, max(score) as best_score,
       count(*) filter (where stage = 'emerging') as emerging_items,
       count(*) filter (where stage = 'early') as early_items,
       sum(views) as total_views_latest
  from public.v_trending_items
 where creator_id is not null
 group by creator_id, platform_id;

-- Topics scored in the most recent run.
create or replace view public.v_topics_latest with (security_invoker = true) as
with latest_run as (select max(observed_at) as at from public.topic_observations)
select t.id as topic_id, t.label, t.key, t.first_observed_at, o.score, o.stage, o.confidence,
       o.platform_count, o.source_count, o.components, o.observed_at,
       split_part(t.key, ':', 2) as platform_id
  from public.topic_observations o
  join latest_run lr on o.observed_at = lr.at
  join public.topics t on t.id = o.topic_id;

-- Most recent run of each collection job.
create or replace view public.v_job_status with (security_invoker = true) as
select distinct on (job) job, platform_id, status, started_at, finished_at, items_in, items_new, error
  from public.job_runs order by job, started_at desc;

-- Item counts per platform and content type.
create or replace view public.v_platform_counts with (security_invoker = true) as
select platform_id, content_type, count(*) as items, max(last_seen_at) as last_seen_at,
       count(*) filter (where first_seen_at > now() - interval '24 hours') as new_24h
  from public.content_items group by platform_id, content_type;

grant select on public.v_trending_items, public.v_rising_creators, public.v_topics_latest, public.v_job_status,
  public.v_platform_counts to authenticated;
revoke all on public.v_trending_items, public.v_rising_creators, public.v_topics_latest, public.v_job_status,
  public.v_platform_counts from anon;
