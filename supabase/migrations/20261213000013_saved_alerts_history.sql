-- Saved items view, trend alerts generated after every trend run, and read access for score history.

-- ---------------------------------------------------------------- alerts
-- Runs right after app.compute_trends(). Creates at most a handful of alerts per run; the daily dedupe index
-- (alerts_dedupe_daily) stops the same item alerting twice in one day. A notification_rules row with
-- enabled = false switches a kind off; no row means on.
create or replace function app.generate_alerts() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_run timestamptz;
  v_prev timestamptz;
  v_topic_run timestamptz;
  v_topic_prev timestamptz;
  n int := 0;
  k int;
begin
  if v_owner is null then return jsonb_build_object('skipped', 'no owner'); end if;
  select max(computed_at) into v_run from public.item_scores where owner_id = v_owner;
  if v_run is null then return jsonb_build_object('skipped', 'no scores'); end if;
  select max(computed_at) into v_prev from public.item_scores where owner_id = v_owner and computed_at < v_run;

  create temp table _off on commit drop as
  select kind from public.notification_rules where owner_id = v_owner and not enabled;

  -- New emerging: strong items newly in the emerging/early stage (not in that stage in the previous run).
  if not exists (select 1 from _off where kind = 'new_emerging') then
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
    select v_owner, 'new_emerging', 'item', s.item_id::text,
           case when s.score >= 90 or s.stage = 'early' then 3 else 2 end,
           'Emerging on ' || p.name || ': ' || left(coalesce(i.title, 'Untitled'), 90),
           'Score ' || round(s.score) || ' · ' || initcap(s.stage) || ' stage'
             || coalesce(' · ' || c.display_name, ''),
           'new_emerging:item:' || s.item_id
      from public.item_scores s
      join public.content_items i on i.id = s.item_id
      join public.platforms p on p.id = i.platform_id
      left join public.creators c on c.id = i.creator_id
     where s.owner_id = v_owner and s.computed_at = v_run
       and s.stage in ('emerging', 'early') and s.score >= 75 and s.confidence <> 'insufficient'
       and not exists (select 1 from public.item_scores ps where ps.item_id = s.item_id
                         and ps.computed_at = v_prev and ps.stage in ('emerging', 'early'))
     order by s.score desc
     limit 5
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;

  -- Rapid growth: velocity far above the platform norm, with enough snapshots to trust it.
  if not exists (select 1 from _off where kind = 'rapid_growth') then
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
    select v_owner, 'rapid_growth', 'item', s.item_id::text,
           case when s.velocity_z >= 4 then 3 else 2 end,
           'Growing fast on ' || p.name || ': ' || left(coalesce(i.title, 'Untitled'), 90),
           'About ' || to_char(round(s.velocity), 'FM999G999G999G999') || ' '
             || case when i.content_type = 'livestream' then 'viewers' else 'views' end
             || ' per hour · ' || round(s.velocity_z::numeric, 1) || '× faster than usual · score ' || round(s.score),
           'rapid_growth:item:' || s.item_id
      from public.item_scores s
      join public.content_items i on i.id = s.item_id
      join public.platforms p on p.id = i.platform_id
     where s.owner_id = v_owner and s.computed_at = v_run
       and s.velocity_z >= 3 and s.velocity > 0 and s.confidence in ('high', 'moderate')
     order by s.velocity_z desc
     limit 5
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;

  -- Saved things that jumped: saved items whose score rose 10+ points since the previous run,
  -- and saved topics whose score rose 10+ points since their previous observation.
  if not exists (select 1 from _off where kind = 'saved_topic') then
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
    select v_owner, 'saved_topic', 'item', s.item_id::text, 2,
           'Saved item rising: ' || left(coalesce(i.title, 'Untitled'), 90),
           'Score ' || round(ps.score) || ' → ' || round(s.score),
           'saved_rise:item:' || s.item_id
      from public.saved_items sv
      join public.item_scores s on s.item_id::text = sv.entity_id and s.computed_at = v_run
      join public.item_scores ps on ps.item_id = s.item_id and ps.computed_at = v_prev
      join public.content_items i on i.id = s.item_id
     where sv.owner_id = v_owner and sv.entity_type = 'item' and s.score - ps.score >= 10
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;

    select max(observed_at) into v_topic_run from public.topic_observations where owner_id = v_owner;
    select max(observed_at) into v_topic_prev from public.topic_observations where owner_id = v_owner and observed_at < v_topic_run;
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
    select v_owner, 'saved_topic', 'topic', t.id::text, 2,
           'Saved topic rising: ' || t.label,
           'Score ' || round(po.score) || ' → ' || round(o.score) || ' · ' || o.source_count || ' creators',
           'saved_rise:topic:' || t.id
      from public.saved_items sv
      join public.topics t on t.id::text = sv.entity_id
      join public.topic_observations o on o.topic_id = t.id and o.observed_at = v_topic_run
      join public.topic_observations po on po.topic_id = t.id and po.observed_at = v_topic_prev
     where sv.owner_id = v_owner and sv.entity_type = 'topic' and o.score - po.score >= 10
    on conflict do nothing;
    get diagnostics k = row_count; n := n + k;
  end if;

  delete from public.alerts where owner_id = v_owner and created_at < now() - interval '30 days';
  return jsonb_build_object('alerts', n);
end;
$$;
revoke all on function app.generate_alerts from public, anon, authenticated;
grant execute on function app.generate_alerts to service_role;

-- Alerts follow every trend run.
select cron.schedule('compute-trends', '40 * * * *', $$select app.compute_trends(); select app.generate_alerts()$$);

-- ---------------------------------------------------------------- saved items
-- Each saved row with what it points to and its latest score. A saved YouTube video removed by the 30-day
-- retention shows with a null label (the app says "no longer available").
create or replace view public.v_saved with (security_invoker = true) as
select sv.id, sv.entity_type, sv.entity_id, sv.note, sv.created_at,
       coalesce(i.title, t.label, c.display_name) as label,
       coalesce(i.platform_id, split_part(t.key, ':', 2), c.platform_id) as platform_id,
       coalesce(i.url, c.profile_url) as url,
       i.thumbnail_url, i.content_type,
       ic.display_name as creator_name,
       coalesce(si.score, so.score) as score,
       coalesce(si.stage, so.stage) as stage,
       coalesce(si.at, so.at) as scored_at
  from public.saved_items sv
  left join public.content_items i on sv.entity_type = 'item' and i.id::text = sv.entity_id
  left join public.creators ic on ic.id = i.creator_id
  left join public.topics t on sv.entity_type = 'topic' and t.id::text = sv.entity_id
  left join public.creators c on sv.entity_type = 'creator' and c.id::text = sv.entity_id
  left join lateral (select score, stage, computed_at as at from public.item_scores
                      where item_id = i.id order by computed_at desc limit 1) si on true
  left join lateral (select score, stage, observed_at as at from public.topic_observations
                      where topic_id = t.id order by observed_at desc limit 1) so on true;

grant select on public.v_saved to authenticated;
revoke all on public.v_saved from anon;
