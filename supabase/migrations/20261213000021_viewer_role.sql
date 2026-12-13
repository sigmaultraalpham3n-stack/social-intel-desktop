-- One read-only "viewer" account the owner can share the app with.
--
--   owner  : everything, as before.
--   viewer : reads all collected data (trends, creators, topics, genres, Performance stats, job status),
--            and keeps their OWN saved items, saved filters, watchlist, alert switches and alerts.
--            Cannot change anything shared: budget caps, schedules, the pause switch, connected accounts,
--            scoring settings, or any collected data. Cannot see the spend ledger, budget or app_state.
--
-- At most one viewer (singleton). The viewer's login is created by the owner from the desktop app
-- (Edge Function manage-viewer, service role) because public sign-ups stay disabled.

create table app.viewer (
  user_id uuid primary key references auth.users (id) on delete cascade,
  singleton boolean not null default true unique check (singleton),
  added_at timestamptz not null default now()
);
alter table app.viewer enable row level security;
alter table app.viewer force row level security;
revoke all on app.viewer from public, anon, authenticated;

create or replace function app.owner_uid() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from app.owner limit 1;
$$;

create or replace function app.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(auth.uid() = (select user_id from app.owner limit 1), false);
$$;

create or replace function app.is_viewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.viewer where user_id = auth.uid());
$$;

revoke all on function app.owner_uid, app.is_owner, app.is_viewer from public, anon;
grant execute on function app.owner_uid, app.is_owner, app.is_viewer to authenticated, service_role;

-- ---------------------------------------------------------------- policy helpers
-- Shared data: the owner reads and writes their rows; the viewer only reads the owner's rows.
-- Call this for every NEW owner-scoped table that the viewer should see.
create or replace function app.share_with_viewer(p_table text) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('drop policy if exists owner_all on public.%I', p_table);
  execute format('drop policy if exists viewer_read on public.%I', p_table);
  execute format($p$create policy owner_all on public.%I for all to authenticated
                   using (owner_id = (select auth.uid()) and (select app.is_owner()))
                   with check (owner_id = (select auth.uid()) and (select app.is_owner()))$p$, p_table);
  execute format($p$create policy viewer_read on public.%I for select to authenticated
                   using ((select app.is_viewer()) and owner_id = (select app.owner_uid()))$p$, p_table);
end;
$$;

-- Owner only: the viewer sees nothing and can write nothing.
create or replace function app.owner_only(p_table text) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('drop policy if exists owner_all on public.%I', p_table);
  execute format('drop policy if exists viewer_read on public.%I', p_table);
  execute format($p$create policy owner_all on public.%I for all to authenticated
                   using (owner_id = (select auth.uid()) and (select app.is_owner()))
                   with check (owner_id = (select auth.uid()) and (select app.is_owner()))$p$, p_table);
end;
$$;

-- Personal: owner and viewer each keep their own rows; nobody else can write.
create or replace function app.personal(p_table text) returns void
language plpgsql set search_path = '' as $$
begin
  execute format('drop policy if exists owner_all on public.%I', p_table);
  execute format('drop policy if exists viewer_read on public.%I', p_table);
  execute format($p$create policy owner_all on public.%I for all to authenticated
                   using (owner_id = (select auth.uid()) and ((select app.is_owner()) or (select app.is_viewer())))
                   with check (owner_id = (select auth.uid()) and ((select app.is_owner()) or (select app.is_viewer())))$p$, p_table);
end;
$$;
revoke all on function app.share_with_viewer, app.owner_only, app.personal from public, anon, authenticated;

set client_min_messages = warning;
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'owner_id' and not a.attisdropped
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    if t.relname in ('api_usage', 'oauth_states') then
      continue; -- api_usage: read-only ledger (owner_read); oauth_states: Edge Functions only, no policies
    elsif t.relname in ('saved_items', 'saved_filters', 'watchlist_terms', 'notification_rules', 'alerts') then
      perform app.personal(t.relname);
    elsif t.relname in ('app_state', 'budget_limits') then
      perform app.owner_only(t.relname);
    else
      perform app.share_with_viewer(t.relname);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- viewer alerts
-- Alerts are generated for the owner after each trend run. Copy each new one to the viewer too,
-- unless the viewer switched that kind off. Same daily dedupe as the owner's.
create or replace function app.copy_alert_to_viewer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owner_id = (select user_id from app.owner limit 1) then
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
revoke all on function app.copy_alert_to_viewer from public, anon, authenticated;
create trigger copy_alert_to_viewer after insert on public.alerts
  for each row execute function app.copy_alert_to_viewer();

-- ---------------------------------------------------------------- app-facing functions
-- 'owner', 'viewer', or null (signed in but neither: the app shows "no access").
create or replace function public.my_role() returns text
language sql stable security definer set search_path = '' as $$
  select case when (select app.is_owner()) then 'owner' when (select app.is_viewer()) then 'viewer' end;
$$;
revoke all on function public.my_role from public, anon;
grant execute on function public.my_role to authenticated;

-- Owner only: who the viewer is (null row if none).
create or replace function public.get_viewer() returns table (email text, added_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select u.email::text, v.added_at from app.viewer v join auth.users u on u.id = v.user_id
   where (select app.is_owner());
$$;
revoke all on function public.get_viewer from public, anon;
grant execute on function public.get_viewer to authenticated;

-- Service role only (Edge Function manage-viewer): mark an existing auth user as the viewer.
create or replace function public.svc_set_viewer(p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user_id = (select user_id from app.owner limit 1) then
    raise exception 'the owner cannot be the viewer' using errcode = '22023';
  end if;
  if exists (select 1 from app.viewer where user_id <> p_user_id) then
    raise exception 'there is already a viewer; remove them first' using errcode = '23505';
  end if;
  insert into app.viewer (user_id) values (p_user_id) on conflict (user_id) do nothing;
end;
$$;

create or replace function public.svc_viewer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select user_id from app.viewer limit 1;
$$;
revoke all on function public.svc_set_viewer, public.svc_viewer_id from public, anon, authenticated;
grant execute on function public.svc_set_viewer, public.svc_viewer_id to service_role;
