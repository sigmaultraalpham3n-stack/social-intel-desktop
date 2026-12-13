-- Creator scores: subscriber growth (from channels.list snapshots) + how well their current items score.
-- Runs hourly at :45 after the trend engine. Components are stored so the app can explain each score.

create or replace function app.compute_creator_scores() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_now timestamptz := now();
  v_run timestamptz := (select max(computed_at) from public.item_scores);
  v_n int := 0;
begin
  if v_owner is null or v_run is null then return jsonb_build_object('skipped', true); end if;

  drop table if exists _cs;
  create temp table _cs on commit drop as
  with items as (
    select i.creator_id, avg(s.score) as avg_item_score, max(s.score) as best_item_score, avg(s.engagement_rate) as avg_eng, count(*) as n_items
      from public.item_scores s join public.content_items i on i.id = s.item_id
     where s.computed_at = v_run and i.creator_id is not null and i.owner_id = v_owner
     group by i.creator_id
  ), latest as (
    select distinct on (creator_id) creator_id, followers, observed_at
      from public.creator_observations where observed_at > v_now - interval '3 days' and followers is not null
     order by creator_id, observed_at desc
  ), prev as (
    select distinct on (o.creator_id) o.creator_id, o.followers, o.observed_at
      from public.creator_observations o join latest l on l.creator_id = o.creator_id
     where o.followers is not null and o.observed_at <= l.observed_at - interval '20 hours'
       and o.observed_at > v_now - interval '10 days'
     order by o.creator_id, o.observed_at desc
  )
  select c.id as creator_id, c.platform_id, it.avg_item_score, it.best_item_score, it.avg_eng, it.n_items,
         l.followers as followers_now, p.followers as followers_prev,
         case when p.followers is not null
              then (l.followers - p.followers) / greatest(extract(epoch from l.observed_at - p.observed_at) / 86400.0, 0.5) end as growth_per_day,
         case when p.followers is not null and p.followers > 0
              then (l.followers - p.followers)::double precision / p.followers end as growth_rate,
         null::double precision as growth_z, null::double precision as size_pct
    from items it join public.creators c on c.id = it.creator_id
    left join latest l on l.creator_id = c.id
    left join prev p on p.creator_id = c.id;

  with st as (
    select platform_id, count(*) as n, percentile_cont(0.5) within group (order by growth_rate) as med
      from _cs where growth_rate is not null group by platform_id
  ), m as (
    select s.platform_id, s.n, s.med,
           percentile_cont(0.5) within group (order by abs(c.growth_rate - s.med)) * 1.4826 as mad_s,
           avg(abs(c.growth_rate - s.med)) * 1.2533 as meanad_s
      from st s join _cs c using (platform_id) where c.growth_rate is not null group by 1, 2, 3
  )
  -- Robust z; when most creators grow identically (MAD = 0) fall back to the mean absolute deviation.
  update _cs c set growth_z = case when m.n >= 8 and coalesce(nullif(m.mad_s, 0), m.meanad_s) > 0
                                   then (c.growth_rate - m.med) / coalesce(nullif(m.mad_s, 0), m.meanad_s) end
    from m where m.platform_id = c.platform_id and c.growth_rate is not null;
  with r as (select creator_id, percent_rank() over (partition by platform_id order by followers_now) as p from _cs where followers_now is not null)
  update _cs c set size_pct = r.p from r where r.creator_id = c.creator_id;

  insert into public.creator_scores (owner_id, creator_id, computed_at, growth_rate, growth_z, avg_engagement, score, components)
  select v_owner, creator_id, v_now, growth_rate, growth_z, avg_eng,
         round(((coalesce(gc * 0.45, 0) + ic * 0.4 + coalesce(sc * 0.15, 0))
               / (0.4 + case when gc is null then 0 else 0.45 end + case when sc is null then 0 else 0.15 end))::numeric, 1),
         jsonb_build_object('growth_component', round(gc::numeric, 1), 'items_component', round(ic::numeric, 1),
           'size_component', round(sc::numeric, 1), 'followers', followers_now, 'followers_per_day', round(growth_per_day::numeric, 1),
           'trending_items', n_items, 'weights', jsonb_build_object('growth', 0.45, 'items', 0.4, 'size', 0.15))
    from (select *, case when growth_z is null then null else 100.0 / (1 + exp(-growth_z)) end as gc,
                 avg_item_score as ic, 100.0 * size_pct as sc from _cs) x;
  get diagnostics v_n = row_count;

  delete from public.creator_scores where owner_id = v_owner and computed_at < v_now - interval '14 days';
  return jsonb_build_object('creators_scored', v_n);
end;
$$;
revoke all on function app.compute_creator_scores from public, anon, authenticated;

-- Extend the creators view (new columns appended so existing app code keeps working).
create or replace view public.v_rising_creators with (security_invoker = true) as
with latest_run as (select max(computed_at) as at from public.creator_scores)
select t.creator_id, max(t.creator_name) as creator_name, max(t.creator_url) as creator_url, t.platform_id,
       count(*) as items, round(avg(t.score)::numeric, 1) as avg_score, max(t.score) as best_score,
       count(*) filter (where t.stage = 'emerging') as emerging_items,
       count(*) filter (where t.stage = 'early') as early_items,
       sum(t.views) as total_views_latest,
       max(cs.score) as creator_score,
       max((cs.components->>'followers')::bigint) as followers,
       max((cs.components->>'followers_per_day')::double precision) as followers_per_day,
       max(cs.growth_rate) as follower_growth_rate,
       max(c.avatar_url) as avatar_url
  from public.v_trending_items t
  left join public.creators c on c.id = t.creator_id
  left join public.creator_scores cs on cs.creator_id = t.creator_id and cs.computed_at = (select at from latest_run)
 where t.creator_id is not null
 group by t.creator_id, t.platform_id;
grant select on public.v_rising_creators to authenticated;
revoke all on public.v_rising_creators from anon;

select cron.schedule('compute-creators', '45 * * * *', $$select app.compute_creator_scores()$$);
