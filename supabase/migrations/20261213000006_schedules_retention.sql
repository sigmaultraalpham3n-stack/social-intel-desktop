-- Scheduling (pg_cron + pg_net) and data retention.
-- Requires two Vault secrets, created once per project (never committed):
--   project_url  = https://<ref>.supabase.co
--   cron_secret  = same random value as the CRON_SECRET Edge Function secret

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Calls an Edge Function with the scheduler secret. Does nothing (with a notice) until secrets exist.
create or replace function app.invoke_function(p_name text) returns void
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
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;
revoke all on function app.invoke_function from public, anon, authenticated;

-- Nightly: roll raw observations into daily rows, then apply retention.
create or replace function app.rollup_and_retention() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.content_observations_daily
    (owner_id, item_id, day, views_last, likes_last, comments_last, shares_last, saves_last, live_viewers_max, n_obs)
  select distinct on (o.item_id, (o.observed_at at time zone 'utc')::date)
         o.owner_id, o.item_id, (o.observed_at at time zone 'utc')::date,
         o.views, o.likes, o.comments, o.shares, o.saves,
         max(o.live_viewers) over w, count(*) over w
    from public.content_observations o
    join public.content_items i on i.id = o.item_id
   where o.observed_at >= now() - interval '2 days'
     and i.retention_class <> 'youtube_30d'
  window w as (partition by o.item_id, (o.observed_at at time zone 'utc')::date)
   order by o.item_id, (o.observed_at at time zone 'utc')::date, o.observed_at desc
  on conflict (item_id, day) do update set
    views_last = excluded.views_last, likes_last = excluded.likes_last, comments_last = excluded.comments_last,
    shares_last = excluded.shares_last, saves_last = excluded.saves_last,
    live_viewers_max = excluded.live_viewers_max, n_obs = excluded.n_obs;

  -- YouTube Developer Policies III.E.4: non-owned YouTube data is kept at most 30 days.
  delete from public.content_items
   where retention_class = 'youtube_30d' and last_seen_at < now() - interval '30 days';
  delete from public.content_observations o
   using public.content_items i
   where i.id = o.item_id and i.retention_class = 'youtube_30d' and o.observed_at < now() - interval '30 days';
  delete from public.creator_observations o
   using public.creators c
   where c.id = o.creator_id and c.platform_id = 'youtube' and o.observed_at < now() - interval '30 days';
  delete from public.creators c
   where c.platform_id = 'youtube' and c.last_seen_at < now() - interval '30 days'
     and not exists (select 1 from public.content_items i where i.creator_id = c.id);

  -- Other platforms: raw snapshots kept 30 days (daily roll-ups kept indefinitely).
  delete from public.content_observations o
   using public.content_items i
   where i.id = o.item_id and i.retention_class = 'standard' and o.observed_at < now() - interval '30 days';
end;
$$;
revoke all on function app.rollup_and_retention from public, anon, authenticated;

select cron.schedule('collect-youtube', '7 */3 * * *', $$select app.invoke_function('collect-youtube')$$);
select cron.schedule('rollup-retention', '30 8 * * *', $$select app.rollup_and_retention()$$);
