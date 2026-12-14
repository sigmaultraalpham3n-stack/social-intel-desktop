-- Several view-only logins, synced app usage, and Lifetime stats (2026-12-14, app 0.1.8).
--
-- 1. Viewers: the owner can now create up to 10 view-only logins (was 1). Each keeps the same limits as before
--    (000021): reads all shared data, changes only their own saved items, alerts and local settings.
-- 2. Usage: every login's app reports its daily minutes and time per page (report_usage). Nobody can write these
--    tables directly. Each login reads its own rows; the owner reads everyone's (to see how viewers use the app).
-- 3. Lifetime: my_lifetime() sums the signed-in login's usage since it started, plus saves, alerts and feedback.

-- ---------------------------------------------------------------- 1. several viewers
alter table app.viewer drop column singleton;  -- drops the one-row unique and check constraints with it
alter table app.viewer add column name text check (name is null or char_length(name) between 1 and 40);

create or replace function public.svc_set_viewer(p_user_id uuid, p_name text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id = (select user_id from app.owner limit 1) then
    raise exception 'the owner cannot be a viewer' using errcode = '22023';
  end if;
  if (select count(*) from app.viewer where user_id <> p_user_id) >= 10 then
    raise exception 'you can have up to 10 viewer logins; remove one first' using errcode = '23505';
  end if;
  insert into app.viewer (user_id, name) values (p_user_id, nullif(trim(p_name), ''))
  on conflict (user_id) do update set name = coalesce(excluded.name, app.viewer.name);
end;
$$;
-- The old one-argument version stays callable by name through the default; drop the old signature.
drop function if exists public.svc_set_viewer(uuid);

create or replace function public.svc_is_viewer(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.viewer where user_id = p_user_id);
$$;
revoke all on function public.svc_set_viewer(uuid, text), public.svc_is_viewer from public, anon, authenticated;
grant execute on function public.svc_set_viewer(uuid, text), public.svc_is_viewer to service_role;

-- ---------------------------------------------------------------- 2. synced usage
create table public.usage_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  open_minutes int not null default 0 check (open_minutes between 0 and 1440),
  active_minutes int not null default 0 check (active_minutes between 0 and 1440),
  launches int not null default 0 check (launches between 0 and 2000),
  -- Last time this day's in-use minutes went up: "last used" (time in the tray doesn't count).
  last_active_at timestamptz,
  primary key (user_id, day)
);

create table public.usage_pages (
  user_id uuid not null references auth.users (id) on delete cascade,
  page text not null check (page ~ '^[a-z0-9-]{1,40}$'),
  seconds bigint not null default 0 check (seconds >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, page)
);

alter table public.usage_days enable row level security;
alter table public.usage_days force row level security;
alter table public.usage_pages enable row level security;
alter table public.usage_pages force row level security;
create policy usage_days_read on public.usage_days for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_owner()));
create policy usage_pages_read on public.usage_pages for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_owner()));
revoke all on public.usage_days, public.usage_pages from public, anon, authenticated;
grant select on public.usage_days, public.usage_pages to authenticated;
grant select, insert, update, delete on public.usage_days, public.usage_pages to service_role;

/**
 * Called by the desktop app every few minutes with its local counters (the last 60 days and the running seconds
 * per page). Counters only grow, so each value is merged with greatest(): sending the same numbers twice is harmless
 * and two PCs can't double count a day. Only the owner or a viewer can report, and only for themselves.
 */
create or replace function public.report_usage(p_days jsonb, p_pages jsonb default '{}') returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_n int;
begin
  if v_uid is null or not ((select app.is_owner()) or (select app.is_viewer())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if jsonb_typeof(p_days) <> 'array' or jsonb_array_length(p_days) > 400 then
    raise exception 'bad usage days' using errcode = '22023';
  end if;
  if p_pages is not null and (jsonb_typeof(p_pages) <> 'object' or (select count(*) from jsonb_object_keys(p_pages)) > 80) then
    raise exception 'bad usage pages' using errcode = '22023';
  end if;

  insert into public.usage_days as u (user_id, day, open_minutes, active_minutes, launches, last_active_at)
  select v_uid, d.day, least(d.open_minutes, 1440), least(d.active_minutes, 1440), least(d.launches, 2000),
         case when d.active_minutes > 0 then now() end
    from (select (e->>'date')::date as day,
                 greatest(coalesce((e->>'openMinutes')::int, 0), 0) as open_minutes,
                 greatest(coalesce((e->>'activeMinutes')::int, 0), 0) as active_minutes,
                 greatest(coalesce((e->>'launches')::int, 0), 0) as launches
            from jsonb_array_elements(p_days) e
           where e->>'date' ~ '^\d{4}-\d{2}-\d{2}$') d
   where d.day between current_date - 400 and current_date + 1
  on conflict (user_id, day) do update set
    open_minutes = greatest(u.open_minutes, excluded.open_minutes),
    active_minutes = greatest(u.active_minutes, excluded.active_minutes),
    launches = greatest(u.launches, excluded.launches),
    last_active_at = case when excluded.active_minutes > u.active_minutes then now() else u.last_active_at end;
  get diagnostics v_n = row_count;

  insert into public.usage_pages as p (user_id, page, seconds)
  select v_uid, k, least(greatest(v::bigint, 0), 10000000000)
    from jsonb_each_text(coalesce(p_pages, '{}')) as t(k, v)
   where k ~ '^[a-z0-9-]{1,40}$' and v ~ '^\d{1,12}$'
  on conflict (user_id, page) do update set
    seconds = greatest(p.seconds, excluded.seconds),
    updated_at = case when excluded.seconds > p.seconds then now() else p.updated_at end;
  return v_n;
end;
$$;
revoke all on function public.report_usage from public, anon;
grant execute on function public.report_usage to authenticated;

-- ---------------------------------------------------------------- owner: the viewer list and one viewer's details
drop function if exists public.get_viewers();
create function public.get_viewers() returns table (
  user_id uuid, email text, name text, added_at timestamptz, last_sign_in_at timestamptz, last_used_at timestamptz,
  active_minutes bigint, active_minutes_7d bigint, days_used bigint, launches bigint, saved bigint
)
language sql stable security definer set search_path = '' as $$
  select v.user_id, u.email::text, v.name, v.added_at, u.last_sign_in_at,
         (select max(d.last_active_at) from public.usage_days d where d.user_id = v.user_id),
         coalesce((select sum(d.active_minutes) from public.usage_days d where d.user_id = v.user_id), 0),
         coalesce((select sum(d.active_minutes) from public.usage_days d where d.user_id = v.user_id and d.day > current_date - 7), 0),
         (select count(*) from public.usage_days d where d.user_id = v.user_id and d.active_minutes > 0),
         coalesce((select sum(d.launches) from public.usage_days d where d.user_id = v.user_id), 0),
         (select count(*) from public.saved_items s where s.owner_id = v.user_id)
    from app.viewer v join auth.users u on u.id = v.user_id
   where (select app.is_owner())
   order by v.added_at;
$$;
revoke all on function public.get_viewers from public, anon;
grant execute on function public.get_viewers to authenticated;

-- What one viewer has been doing: daily minutes (90 days), time per page, and what they saved (newest 100).
create or replace function public.viewer_details(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_owner()) or not exists (select 1 from app.viewer where user_id = p_user_id) then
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
revoke all on function public.viewer_details from public, anon;
grant execute on function public.viewer_details to authenticated;

-- ---------------------------------------------------------------- 3. lifetime (any login, about itself)
create or replace function public.my_lifetime() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_owner boolean := (select app.is_owner());
begin
  if v_uid is null or not (v_owner or (select app.is_viewer())) then return null; end if;
  return jsonb_build_object(
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', d.day, 'openMinutes', d.open_minutes,
                        'activeMinutes', d.active_minutes, 'launches', d.launches) order by d.day)
                        from public.usage_days d where d.user_id = v_uid), '[]'),
    'pages', coalesce((select jsonb_object_agg(p.page, p.seconds) from public.usage_pages p where p.user_id = v_uid), '{}'),
    'saved', (select count(*) from public.saved_items s where s.owner_id = v_uid),
    'alerts', (select count(*) from public.alerts a where a.owner_id = v_uid),
    'feedback', (select count(*) from public.feedback f where f.user_id = v_uid),
    'memberSince', (select u.created_at from auth.users u where u.id = v_uid),
    -- Shared data, the same for every login: how much the cloud has collected in total.
    'itemsCollected', (select count(*) from public.content_items i where i.owner_id = (select app.owner_uid())),
    'creatorsSeen', (select count(*) from public.creators c where c.owner_id = (select app.owner_uid())),
    'trackedAccounts', (select count(*) from public.tracked_accounts t where t.owner_id = (select app.owner_uid()))
  );
end;
$$;
revoke all on function public.my_lifetime from public, anon;
grant execute on function public.my_lifetime to authenticated;
