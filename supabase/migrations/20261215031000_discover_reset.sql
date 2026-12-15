-- Discover reset (Jackson, 2026-12-15): an owner / co-owner button that wipes the Discover tabs (Overview, Trending Now,
-- Emerging Trends, Trending Videos, Trending Topics, Rising Creators, Highlights) and starts them from scratch, for when
-- the content "dries up" or too much foreign content piled up.
--
-- Wiped: collected trend items and everything hanging off them (snapshots, scores, genres, hashtags, highlights),
-- topics and their history, genre and creator scores.
-- Kept: anything a person saved (items and topics), items of accounts someone tracks, items of linked own channels,
-- creators, alerts, AI results, usage, settings, people.
-- Then: YouTube and Twitch (with clips) collect straight away, and a one-off follow-up job scores the fresh data about
-- 4 minutes later and refreshes highlights, so the tabs fill up again within ~5 minutes instead of waiting for the hour.

-- invoke_function with a JSON body (the original sends {}). collect-twitch reads {"full": true} as "include clips".
create or replace function app.invoke_function_with(p_name text, p_body jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'project_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret';
  if v_url is null or v_secret is null then
    raise notice 'Scheduler secrets not configured; skipping %', p_name;
    return;
  end if;
  perform net.http_post(
    url := v_url || '/functions/v1/' || p_name,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', v_secret),
    body := coalesce(p_body, '{}'::jsonb),
    timeout_milliseconds := 120000
  );
end;
$$;
revoke all on function app.invoke_function_with from public, anon, authenticated;

create or replace function public.reset_discover() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select app.owner_uid());
  v_last timestamptz;
  v_items int;
  v_topics int;
  v_paused boolean;
  v_at timestamptz := now();
begin
  if not (select app.is_admin()) then
    raise exception 'only the owner or a co-owner can reset Discover' using errcode = '42501';
  end if;
  select (value->>'at')::timestamptz into v_last from public.app_state where owner_id = v_owner and key = 'discover_reset';
  if v_last is not null and v_last > v_at - interval '10 minutes' then
    raise exception 'Discover was reset less than 10 minutes ago. Give the fresh data a few minutes first.' using errcode = '55000';
  end if;

  -- Scores first, so the Discover views are empty (not half-wiped) the moment this commits.
  delete from public.item_scores where owner_id = v_owner;
  delete from public.creator_scores where owner_id = v_owner;
  delete from public.genre_observations where owner_id = v_owner;

  delete from public.content_items i
   where i.owner_id = v_owner
     and not exists (select 1 from public.saved_items s where s.entity_type = 'item' and s.entity_id = i.id::text)
     and not exists (select 1 from public.tracked_accounts t where t.creator_id is not null and t.creator_id = i.creator_id)
     and not exists (select 1 from public.own_content_observations o where o.item_id = i.id);
  get diagnostics v_items = row_count;

  delete from public.topic_observations where owner_id = v_owner;
  delete from public.topic_platform_stats where owner_id = v_owner;
  delete from public.topics t
   where t.owner_id = v_owner
     and not exists (select 1 from public.saved_items s where s.entity_type = 'topic' and s.entity_id = t.id::text);
  get diagnostics v_topics = row_count;

  insert into public.app_state (owner_id, key, value)
  values (v_owner, 'discover_reset', jsonb_build_object('at', v_at, 'by', auth.uid(), 'items', v_items, 'topics', v_topics))
  on conflict (owner_id, key) do update set value = excluded.value, updated_at = now();

  select coalesce((select (value)::text = 'false' from public.app_state where owner_id = v_owner and key = 'monitoring_enabled'), false)
    into v_paused;
  if not v_paused then
    perform app.invoke_function_with('collect-youtube', '{}'::jsonb);
    perform app.invoke_function_with('collect-twitch', '{"full": true}'::jsonb);
    perform cron.schedule('discover-reset-followup', '* * * * *', 'select app.discover_reset_followup()');
  end if;
  return jsonb_build_object('at', v_at, 'items', v_items, 'topics', v_topics, 'collecting', not v_paused);
end;
$$;
revoke all on function public.reset_discover from public, anon;
grant execute on function public.reset_discover to authenticated;

-- Runs every minute only while a reset is fresh: scores the new data once it has had ~4 minutes to arrive, starts a
-- highlights pass, then removes itself. Gives up after 30 minutes so it can never keep running.
create or replace function app.discover_reset_followup() returns void
language plpgsql security definer set search_path = '' as $$
declare v_at timestamptz;
begin
  select (value->>'at')::timestamptz into v_at from public.app_state
   where owner_id = (select app.owner_uid()) and key = 'discover_reset';
  if v_at is null or now() - v_at > interval '30 minutes' then
    perform cron.unschedule('discover-reset-followup');
    return;
  end if;
  if now() - v_at < interval '4 minutes' then return; end if;
  perform app.compute_trends();
  perform app.invoke_function('collect-highlights');
  perform cron.unschedule('discover-reset-followup');
end;
$$;
revoke all on function app.discover_reset_followup from public, anon, authenticated;

-- When Discover was last reset and by whom (name or email), for the Settings card. Owner and co-owners only.
create or replace function public.discover_reset_info() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when (select app.is_admin()) then (
    select jsonb_build_object('at', s.value->'at', 'items', s.value->'items', 'topics', s.value->'topics',
             'by', coalesce((select v.name from app.viewer v where v.user_id = (s.value->>'by')::uuid),
                            (select case when (s.value->>'by')::uuid = (select app.owner_uid()) then 'Owner' end),
                            (select u.email from auth.users u where u.id = (s.value->>'by')::uuid)))
      from public.app_state s
     where s.owner_id = (select app.owner_uid()) and s.key = 'discover_reset')
  end;
$$;
revoke all on function public.discover_reset_info from public, anon;
grant execute on function public.discover_reset_info to authenticated;
