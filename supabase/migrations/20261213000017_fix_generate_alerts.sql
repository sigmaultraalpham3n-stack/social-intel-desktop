-- Fix: app.generate_alerts referenced platforms.name (the column is display_name), so it failed at run time.
-- Because the compute-trends cron runs compute_trends and generate_alerts in one command (one transaction),
-- that failure also rolled back the hourly trend scores. This re-creates the function with the right column
-- and splits the cron so a future alert failure can never undo trend scoring.
-- Also safe to call twice in one transaction (temp table is dropped first).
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

  drop table if exists _off; -- safe to call twice in one transaction
  create temp table _off on commit drop as
  select kind from public.notification_rules where owner_id = v_owner and not enabled;

  -- New emerging: strong items newly in the emerging/early stage (not in that stage in the previous run).
  if not exists (select 1 from _off where kind = 'new_emerging') then
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
    select v_owner, 'new_emerging', 'item', s.item_id::text,
           case when s.score >= 90 or s.stage = 'early' then 3 else 2 end,
           'Emerging on ' || p.display_name || ': ' || left(coalesce(i.title, 'Untitled'), 90),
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
           'Growing fast on ' || p.display_name || ': ' || left(coalesce(i.title, 'Untitled'), 90),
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

select cron.schedule('compute-trends', '40 * * * *', $$select app.compute_trends()$$);
select cron.schedule('generate-alerts', '42 * * * *', $$select app.generate_alerts()$$);
