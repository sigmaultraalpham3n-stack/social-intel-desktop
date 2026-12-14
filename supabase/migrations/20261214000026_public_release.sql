-- Public release (2026-12-14, app 0.2.0).
--
-- 1. People: up to 100 logins besides the owner. Each is a "member" (was "viewer") or a "co-owner".
--    Co-owners get the owner's powers (settings, schedules, budget caps, pause switch, feedback, usage panels) and can
--    add, approve and remove members. Only the owner can make or remove co-owners. Nobody can remove the owner.
-- 2. Clean slate: tracked accounts, Performance accounts and their stats are now personal (each login sees only its
--    own). Saved items, filters, watchlist, alert switches and alerts already were. Shared trend data stays shared.
--    Alerts about saved things are made for each person from their own saves (they used to be copied from the
--    owner's, which would have shown the owner's saves to everyone).
-- 3. Access requests: someone with the app can ask for access (Edge Function request-access). Their login exists
--    but has no role ("pending") until the owner or a co-owner approves it; a pending login reads nothing.
-- 4. Per-person YouTube link for the Performance tab (performance_links), replacing the owner-only app_state handle.

-- ---------------------------------------------------------------- 1. roles
alter table app.viewer add column role text not null default 'member' check (role in ('member', 'co_owner'));

-- ---------------------------------------------------------------- 3. access requests (the table comes first: functions below use it)
create table app.access_requests (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null check (char_length(email) <= 320),
  name text check (name is null or char_length(name) between 1 and 40),
  note text check (note is null or char_length(note) <= 300),
  created_at timestamptz not null default now()
);
alter table app.access_requests enable row level security;
alter table app.access_requests force row level security;
revoke all on app.access_requests from public, anon, authenticated;


create or replace function app.is_co_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.viewer where user_id = auth.uid() and role = 'co_owner');
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select app.is_owner()) or (select app.is_co_owner());
$$;
revoke all on function app.is_co_owner, app.is_admin from public, anon;
grant execute on function app.is_co_owner, app.is_admin to authenticated, service_role;

drop function if exists public.svc_set_viewer(uuid, text);
create function public.svc_set_viewer(p_user_id uuid, p_name text default null, p_role text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id = (select user_id from app.owner limit 1) then
    raise exception 'the owner cannot be a member' using errcode = '22023';
  end if;
  if p_role is not null and p_role not in ('member', 'co_owner') then
    raise exception 'unknown role %', p_role using errcode = '22023';
  end if;
  if not exists (select 1 from app.viewer where user_id = p_user_id)
     and (select count(*) from app.viewer) >= 100 then
    raise exception 'you can have up to 100 people; remove one first' using errcode = '23505';
  end if;
  insert into app.viewer (user_id, name, role) values (p_user_id, nullif(trim(p_name), ''), coalesce(p_role, 'member'))
  on conflict (user_id) do update set name = coalesce(excluded.name, app.viewer.name),
                                      role = coalesce(p_role, app.viewer.role);
  delete from app.access_requests where user_id = p_user_id;
end;
$$;

-- 'owner', 'co_owner', 'member', 'pending' or null. Used by Edge Functions to check the caller.
create or replace function public.svc_user_role(p_user_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_user_id = (select user_id from app.owner limit 1) then 'owner'
    when exists (select 1 from app.viewer where user_id = p_user_id and role = 'co_owner') then 'co_owner'
    when exists (select 1 from app.viewer where user_id = p_user_id) then 'member'
    when exists (select 1 from app.access_requests where user_id = p_user_id) then 'pending'
  end;
$$;

-- Service role only (request-access): record a request for a login it just created. At most 200 waiting at once.
create or replace function public.svc_add_access_request(p_user_id uuid, p_email text, p_name text, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from app.access_requests) >= 200 then
    raise exception 'too many waiting requests' using errcode = '23505';
  end if;
  insert into app.access_requests (user_id, email, name, note)
  values (p_user_id, lower(trim(p_email)), nullif(trim(p_name), ''), nullif(trim(p_note), ''));
end;
$$;

create or replace function public.svc_waiting_requests() returns int
language sql stable security definer set search_path = '' as $$ select count(*)::int from app.access_requests; $$;

revoke all on function public.svc_set_viewer(uuid, text, text), public.svc_user_role, public.svc_add_access_request, public.svc_waiting_requests
  from public, anon, authenticated;
grant execute on function public.svc_set_viewer(uuid, text, text), public.svc_user_role, public.svc_add_access_request, public.svc_waiting_requests
  to service_role;

-- Owner and co-owners: who is waiting.
create or replace function public.get_access_requests() returns table (user_id uuid, email text, name text, note text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.user_id, r.email, r.name, r.note, r.created_at from app.access_requests r
   where (select app.is_admin()) order by r.created_at;
$$;
revoke all on function public.get_access_requests from public, anon;
grant execute on function public.get_access_requests to authenticated;

-- The app keeps the old word 'viewer' for members so earlier app versions keep working.
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when (select app.is_owner()) then 'owner'
    when (select app.is_co_owner()) then 'co_owner'
    when (select app.is_viewer()) then 'viewer'
    when exists (select 1 from app.access_requests where user_id = auth.uid()) then 'pending'
  end;
$$;

-- ---------------------------------------------------------------- 2. clean slate: personal tables
set client_min_messages = warning;

-- Tracked accounts: each person keeps their own list (owner, co-owners and members alike).
select app.personal('tracked_accounts');

-- Performance accounts and their numbers: each person reads only their own; only Edge Functions write them,
-- except that a person may disconnect (delete) their own account.
do $$
declare t text;
begin
  foreach t in array array['connected_accounts', 'own_account_observations', 'own_content_observations', 'own_audience_snapshots'] loop
    execute format('drop policy if exists owner_all on public.%I', t);
    execute format('drop policy if exists viewer_read on public.%I', t);
    execute format('drop policy if exists personal_read on public.%I', t);
    execute format($p$create policy personal_read on public.%I for select to authenticated
                     using (owner_id = (select auth.uid()) and ((select app.is_owner()) or (select app.is_viewer())))$p$, t);
  end loop;
end $$;
drop policy if exists personal_delete on public.connected_accounts;
create policy personal_delete on public.connected_accounts for delete to authenticated
  using (owner_id = (select auth.uid()) and ((select app.is_owner()) or (select app.is_viewer())));
revoke insert, update on public.connected_accounts, public.own_account_observations, public.own_content_observations, public.own_audience_snapshots from authenticated;
grant select on public.connected_accounts, public.own_account_observations, public.own_content_observations, public.own_audience_snapshots to authenticated;
grant delete on public.connected_accounts to authenticated;

-- Each person's YouTube channel for the Performance tab.
create table public.performance_links (
  owner_id uuid primary key default app.owner_id() references auth.users (id) on delete cascade,
  youtube_handle text check (youtube_handle is null or youtube_handle ~ '^(@[A-Za-z0-9._-]{3,30}|UC[A-Za-z0-9_-]{22})$'),
  updated_at timestamptz not null default now(),
  -- Set by collect-own: why the last lookup failed, in words for people (null when it worked).
  youtube_error text check (youtube_error is null or char_length(youtube_error) <= 300)
);
alter table public.performance_links enable row level security;
alter table public.performance_links force row level security;
create policy personal_read on public.performance_links for select to authenticated
  using (owner_id = (select auth.uid()) and ((select app.is_owner()) or (select app.is_viewer())));
revoke all on public.performance_links from public, anon, authenticated;
grant select on public.performance_links to authenticated;
grant select, insert, update, delete on public.performance_links to service_role;

-- The owner's handle moves over from app_state.
insert into public.performance_links (owner_id, youtube_handle)
select s.owner_id, s.value #>> '{}' from public.app_state s
 where s.key = 'own_youtube_handle' and jsonb_typeof(s.value) = 'string'
   and (s.value #>> '{}') ~ '^(@[A-Za-z0-9._-]{3,30}|UC[A-Za-z0-9_-]{22})$'
on conflict (owner_id) do nothing;

/**
 * Links (or with null, unlinks) the signed-in person's YouTube channel. Changing it removes the old channel's
 * Performance numbers, so nobody ends up looking at a channel that isn't theirs any more.
 */
create or replace function public.set_youtube_link(p_handle text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_h text := nullif(trim(p_handle), '');
begin
  if v_uid is null or not ((select app.is_owner()) or (select app.is_viewer())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if v_h is not null and v_h !~ '^UC' and left(v_h, 1) <> '@' then v_h := '@' || v_h; end if;
  if v_h is not null and v_h !~ '^(@[A-Za-z0-9._-]{3,30}|UC[A-Za-z0-9_-]{22})$' then
    raise exception 'That doesn''t look like a YouTube handle (like @yourname).' using errcode = '22023';
  end if;
  if v_h is distinct from (select youtube_handle from public.performance_links where owner_id = v_uid) then
    delete from public.connected_accounts where owner_id = v_uid and platform_id = 'youtube';
  end if;
  insert into public.performance_links (owner_id, youtube_handle, updated_at, youtube_error) values (v_uid, v_h, now(), null)
  on conflict (owner_id) do update set youtube_handle = excluded.youtube_handle, updated_at = now(), youtube_error = null;
  return v_h;
end;
$$;
revoke all on function public.set_youtube_link from public, anon;
grant execute on function public.set_youtube_link to authenticated;

-- Tracked accounts: owner and co-owners up to 25, members up to 10. Across everyone, at most 150 different YouTube
-- channels (each costs about 24 of the 10,000 free daily YouTube quota units). The same channel tracked by several
-- people is looked up once.
create or replace function app.tracked_accounts_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cap int := case when new.owner_id = (select user_id from app.owner limit 1)
                      or exists (select 1 from app.viewer where user_id = new.owner_id and role = 'co_owner') then 25 else 10 end;
begin
  if (select count(*) from public.tracked_accounts where owner_id = new.owner_id) >= v_cap then
    raise exception 'You can track up to % accounts. Remove one first.', v_cap using errcode = '23514';
  end if;
  if new.platform_id = 'youtube'
     and not exists (select 1 from public.tracked_accounts where platform_id = 'youtube' and input = new.input)
     and (select count(distinct input) from public.tracked_accounts where platform_id = 'youtube') >= 150 then
    raise exception 'The app has reached its shared limit of 150 tracked YouTube channels. Try a channel someone already tracks, or try again later.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- co-owners: the owner's settings and panels
do $$
declare t text;
begin
  foreach t in array array['app_state', 'budget_limits', 'api_usage'] loop
    execute format('drop policy if exists co_owner_read on public.%I', t);
    execute format($p$create policy co_owner_read on public.%I for select to authenticated
                     using ((select app.is_co_owner()) and owner_id = (select app.owner_uid()))$p$, t);
  end loop;
end $$;

drop policy if exists feedback_owner_read on public.feedback;
create policy feedback_owner_read on public.feedback for select to authenticated using ((select app.is_admin()));
alter table public.feedback drop constraint if exists feedback_role_check;
alter table public.feedback add constraint feedback_role_check check (role in ('owner', 'co_owner', 'viewer'));

drop policy if exists usage_days_read on public.usage_days;
drop policy if exists usage_pages_read on public.usage_pages;
create policy usage_days_read on public.usage_days for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));
create policy usage_pages_read on public.usage_pages for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));

create or replace function public.set_monitoring(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then raise exception 'only the owner or a co-owner can pause collection' using errcode = '42501'; end if;
  insert into public.app_state (owner_id, key, value) values ((select app.owner_uid()), 'monitoring_enabled', to_jsonb(coalesce(p_enabled, true)))
  on conflict (owner_id, key) do update set value = excluded.value, updated_at = now();
  return coalesce(p_enabled, true);
end;
$$;
revoke all on function public.set_monitoring from public, anon;
grant execute on function public.set_monitoring to authenticated;

create or replace function public.set_collection_schedule(p_job text, p_every_minutes int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_cron text;
begin
  if not (select app.is_admin()) then
    raise exception 'only the owner or a co-owner can change schedules' using errcode = '42501';
  end if;
  if app.schedule_options(p_job) is null then raise exception 'unknown job %', p_job using errcode = '22023'; end if;
  if not (p_every_minutes = any (app.schedule_options(p_job))) then
    raise exception 'interval % is not allowed for %', p_every_minutes, p_job using errcode = '22023';
  end if;
  v_cron := app.schedule_cron(p_job, p_every_minutes);
  perform cron.schedule(p_job, v_cron, format('select app.invoke_function(%L)', p_job));
  insert into public.app_state (owner_id, key, value) values (v_owner, 'collection_schedule', jsonb_build_object(p_job, p_every_minutes))
  on conflict (owner_id, key) do update set value = public.app_state.value || excluded.value, updated_at = now();
  return jsonb_build_object('job', p_job, 'every_minutes', p_every_minutes, 'cron', v_cron);
end;
$$;

create or replace function public.get_collection_schedules()
returns table (job text, every_minutes int, options int[], cron text)
language sql stable security definer set search_path = '' as $$
  select j.job,
         coalesce((select (s.value->>j.job)::int from public.app_state s
                    where s.owner_id = (select app.owner_uid()) and s.key = 'collection_schedule'), j.def),
         app.schedule_options(j.job),
         (select c.schedule from cron.job c where c.jobname = j.job)
    from (values ('collect-youtube', 180), ('collect-twitch', 60), ('collect-own', 360)) j(job, def)
   where (select app.is_admin());
$$;

create or replace function public.set_budget_cap(p_scope text, p_cap numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select app.owner_uid());
  v_total numeric;
begin
  if not (select app.is_admin()) then raise exception 'only the owner or a co-owner can change budget caps' using errcode = '42501'; end if;
  if p_cap is null or p_cap < 0 or p_cap > 20 then
    raise exception 'cap must be between $0 and $20' using errcode = '22023';
  end if;
  if p_scope = 'total' then
    if exists (select 1 from public.budget_limits where owner_id = v_owner and scope <> 'total' and monthly_cap_usd > p_cap) then
      raise exception 'lower the provider caps first: one is above $%', p_cap using errcode = '22023';
    end if;
  else
    select monthly_cap_usd into v_total from public.budget_limits where owner_id = v_owner and scope = 'total';
    if p_cap > coalesce(v_total, 0) then
      raise exception 'a provider cap cannot be above the total cap ($%)', v_total using errcode = '22023';
    end if;
  end if;
  update public.budget_limits set monthly_cap_usd = round(p_cap, 2), updated_at = now() where owner_id = v_owner and scope = p_scope;
  if not found then raise exception 'unknown budget %', p_scope using errcode = '22023'; end if;
end;
$$;

-- People list for the owner and co-owners (now with each person's role).
drop function if exists public.get_viewers();
create function public.get_viewers() returns table (
  user_id uuid, email text, name text, role text, added_at timestamptz, last_sign_in_at timestamptz, last_used_at timestamptz,
  active_minutes bigint, active_minutes_7d bigint, days_used bigint, launches bigint, saved bigint
)
language sql stable security definer set search_path = '' as $$
  select v.user_id, u.email::text, v.name, v.role, v.added_at, u.last_sign_in_at,
         (select max(d.last_active_at) from public.usage_days d where d.user_id = v.user_id),
         coalesce((select sum(d.active_minutes) from public.usage_days d where d.user_id = v.user_id), 0),
         coalesce((select sum(d.active_minutes) from public.usage_days d where d.user_id = v.user_id and d.day > current_date - 7), 0),
         (select count(*) from public.usage_days d where d.user_id = v.user_id and d.active_minutes > 0),
         coalesce((select sum(d.launches) from public.usage_days d where d.user_id = v.user_id), 0),
         (select count(*) from public.saved_items s where s.owner_id = v.user_id)
    from app.viewer v join auth.users u on u.id = v.user_id
   where (select app.is_admin())
   order by v.role = 'co_owner' desc, v.added_at;
$$;
revoke all on function public.get_viewers from public, anon;
grant execute on function public.get_viewers to authenticated;

create or replace function public.viewer_details(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) or not exists (select 1 from app.viewer where user_id = p_user_id) then
    return null;
  end if;
  return jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d.day, 'openMinutes', d.open_minutes,
                        'activeMinutes', d.active_minutes, 'launches', d.launches) order by d.day)
                        from public.usage_days d where d.user_id = p_user_id and d.day > current_date - 90), '[]'),
    'pages', coalesce((select jsonb_agg(jsonb_build_object('page', p.page, 'seconds', p.seconds) order by p.seconds desc)
                         from public.usage_pages p where p.user_id = p_user_id), '[]'),
    'saved', coalesce((select jsonb_agg(x order by x->>'createdAt' desc) from (
        select jsonb_build_object(
                 'entityType', sv.entity_type, 'createdAt', sv.created_at,
                 'label', coalesce(i.title, t.label, c.display_name),
                 'platform', coalesce(i.platform_id, split_part(t.key, ':', 2), c.platform_id),
                 'url', coalesce(i.url, c.profile_url)) as x
          from public.saved_items sv
          left join public.content_items i on sv.entity_type = 'item' and i.id::text = sv.entity_id
          left join public.topics t on sv.entity_type = 'topic' and t.id::text = sv.entity_id
          left join public.creators c on sv.entity_type = 'creator' and c.id::text = sv.entity_id
         where sv.owner_id = p_user_id
         order by sv.created_at desc limit 100) s), '[]'),
    'alertsTotal', (select count(*) from public.alerts a where a.owner_id = p_user_id),
    'alertsUnread', (select count(*) from public.alerts a where a.owner_id = p_user_id and a.read_at is null),
    'firstUsed', (select min(d.day) from public.usage_days d where d.user_id = p_user_id)
  );
end;
$$;

-- ---------------------------------------------------------------- alerts: nobody receives alerts about someone else's saves
create or replace function app.copy_alert_to_viewer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id = (select user_id from app.owner limit 1) and new.rule_kind in ('new_emerging', 'rapid_growth') then
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key, created_at)
    select v.user_id, new.rule_kind, new.entity_type, new.entity_id, new.importance, new.title, new.body, new.dedupe_key, new.created_at
      from app.viewer v
     where not exists (select 1 from public.notification_rules r
                        where r.owner_id = v.user_id and r.kind = new.rule_kind and not r.enabled)
    on conflict do nothing;
  end if;
  return null;
end;
$$;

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

  -- New emerging and rapid growth: made for the owner, then copied to everyone else by copy_alert_to_viewer.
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

  -- Saved things that jumped: for every person (owner, co-owners, members), from their own saves only,
  -- unless that person switched this kind off.
  insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
  select sv.owner_id, 'saved_topic', 'item', s.item_id::text, 2,
         'Saved item rising: ' || left(coalesce(i.title, 'Untitled'), 90),
         'Score ' || round(ps.score) || ' → ' || round(s.score),
         'saved_rise:item:' || s.item_id
    from public.saved_items sv
    join public.item_scores s on s.item_id::text = sv.entity_id and s.computed_at = v_run
    join public.item_scores ps on ps.item_id = s.item_id and ps.computed_at = v_prev
    join public.content_items i on i.id = s.item_id
   where sv.entity_type = 'item' and s.score - ps.score >= 10
     and (sv.owner_id = v_owner or exists (select 1 from app.viewer v where v.user_id = sv.owner_id))
     and not exists (select 1 from public.notification_rules r where r.owner_id = sv.owner_id and r.kind = 'saved_topic' and not r.enabled)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  select max(observed_at) into v_topic_run from public.topic_observations where owner_id = v_owner;
  select max(observed_at) into v_topic_prev from public.topic_observations where owner_id = v_owner and observed_at < v_topic_run;
  insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
  select sv.owner_id, 'saved_topic', 'topic', t.id::text, 2,
         'Saved topic rising: ' || t.label,
         'Score ' || round(po.score) || ' → ' || round(o.score) || ' · ' || o.source_count || ' creators',
         'saved_rise:topic:' || t.id
    from public.saved_items sv
    join public.topics t on t.id::text = sv.entity_id
    join public.topic_observations o on o.topic_id = t.id and o.observed_at = v_topic_run
    join public.topic_observations po on po.topic_id = t.id and po.observed_at = v_topic_prev
   where sv.entity_type = 'topic' and o.score - po.score >= 10
     and (sv.owner_id = v_owner or exists (select 1 from app.viewer v where v.user_id = sv.owner_id))
     and not exists (select 1 from public.notification_rules r where r.owner_id = sv.owner_id and r.kind = 'saved_topic' and not r.enabled)
  on conflict do nothing;
  get diagnostics k = row_count; n := n + k;

  delete from public.alerts where created_at < now() - interval '30 days';
  return jsonb_build_object('alerts', n);
end;
$$;
revoke all on function app.generate_alerts from public, anon, authenticated;
grant execute on function app.generate_alerts to service_role;

-- ---------------------------------------------------------------- lifetime: your own numbers only
create or replace function public.my_lifetime() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not ((select app.is_owner()) or (select app.is_viewer())) then return null; end if;
  return jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d.day, 'openMinutes', d.open_minutes,
                        'activeMinutes', d.active_minutes, 'launches', d.launches) order by d.day)
                        from public.usage_days d where d.user_id = v_uid), '[]'),
    'pages', coalesce((select jsonb_object_agg(p.page, p.seconds) from public.usage_pages p where p.user_id = v_uid), '{}'),
    'saved', (select count(*) from public.saved_items s where s.owner_id = v_uid),
    'alerts', (select count(*) from public.alerts a where a.owner_id = v_uid),
    'feedback', (select count(*) from public.feedback f where f.user_id = v_uid),
    'memberSince', (select u.created_at from auth.users u where u.id = v_uid),
    'trackedAccounts', (select count(*) from public.tracked_accounts t where t.owner_id = v_uid),
    'linkedAccounts', (select count(*) from public.connected_accounts c where c.owner_id = v_uid),
    'watchlist', (select count(*) from public.watchlist_terms w where w.owner_id = v_uid),
    'savedFilters', (select count(*) from public.saved_filters f where f.owner_id = v_uid),
    -- Shared data, the same for every login: how much the cloud has collected in total.
    'itemsCollected', (select count(*) from public.content_items i where i.owner_id = (select app.owner_uid())),
    'creatorsSeen', (select count(*) from public.creators c where c.owner_id = (select app.owner_uid()))
  );
end;
$$;
