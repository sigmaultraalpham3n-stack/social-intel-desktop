-- Admin records (2026-12-15, app 0.3.0). Owner and co-owners only.
--
-- 1. account_status: one row per person with VIP (granted, paid, waiting for a grant = the "+"), beta tester flag,
--    a strike tally and a private note. app.is_vip(uuid) / app.is_beta(uuid) are the ONLY way other features read
--    VIP and beta (profiles/themes/banners migration 000040 stubs them; this file replaces the stubs).
-- 2. admin_log: every admin action on a person (create, approve, deny, remove, role, password reset, strikes, VIP,
--    beta, username changes, inventory, messages). Rows keep the emails as text, so a removed person's history stays.
-- 3. get_records(): the Records tab. Passwords are never stored or shown (Supabase Auth keeps only a hash); the tab
--    offers a password reset instead.
--
-- Who may act on whom (same rule as the manage-viewer Edge Function): the owner on anyone; a co-owner on members and
-- waiting requests only (never the owner or another co-owner).

-- ---------------------------------------------------------------- 1. account status
create table app.account_status (
  user_id uuid primary key references auth.users (id) on delete cascade,
  is_vip boolean not null default false,
  vip_granted_at timestamptz,
  vip_granted_by uuid references auth.users (id) on delete set null,
  -- Last successful VIP payment (set by the payment webhook, migration 000053).
  vip_paid_at timestamptz,
  -- Paid but VIP not granted yet: the "+" next to their name until an owner or co-owner presses Grant VIP.
  vip_pending boolean not null default false,
  vip_cancelled_at timestamptz,
  is_beta boolean not null default false,
  strikes int not null default 0 check (strikes between 0 and 99),
  admin_note text check (admin_note is null or char_length(admin_note) <= 1000),
  updated_at timestamptz not null default now()
);
alter table app.account_status enable row level security;
alter table app.account_status force row level security;
revoke all on app.account_status from public, anon, authenticated;

create or replace function app.is_vip(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.is_vip from app.account_status s where s.user_id = p_user), false);
$$;
create or replace function app.is_beta(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.is_beta from app.account_status s where s.user_id = p_user), false);
$$;
revoke all on function app.is_vip(uuid), app.is_beta(uuid) from public, anon;
grant execute on function app.is_vip(uuid), app.is_beta(uuid) to authenticated, service_role;

-- 'owner', 'co_owner', 'member', 'pending' or null for any user id (no caller check: used inside checked functions).
create or replace function app.role_of(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when p_user = (select user_id from app.owner limit 1) then 'owner'
    when exists (select 1 from app.viewer where user_id = p_user and role = 'co_owner') then 'co_owner'
    when exists (select 1 from app.viewer where user_id = p_user) then 'member'
    when exists (select 1 from app.access_requests where user_id = p_user) then 'pending'
  end;
$$;
revoke all on function app.role_of(uuid) from public, anon, authenticated;

-- May `p_actor` change things about `p_target`? Owner: anyone. Co-owner: members and waiting requests.
create or replace function app.may_manage(p_actor uuid, p_target uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(case app.role_of(p_actor)
    when 'owner' then app.role_of(p_target) is not null
    when 'co_owner' then app.role_of(p_target) in ('member', 'pending')
  end, false);
$$;
revoke all on function app.may_manage(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. admin log
create table public.admin_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_id uuid,
  actor_email text,
  target_id uuid,
  target_email text,
  action text not null check (action ~ '^[a-z_]{2,40}$'),
  detail jsonb not null default '{}'::jsonb check (pg_column_size(detail) <= 4000)
);
create index admin_log_target on public.admin_log (target_id, at desc);
create index admin_log_at on public.admin_log (at desc);
alter table public.admin_log enable row level security;
alter table public.admin_log force row level security;
revoke all on public.admin_log from public, anon, authenticated;
grant select, insert on public.admin_log to service_role;

-- Writes one log row. Not callable by people directly; checked functions and Edge Functions (svc_admin_log) use it.
create or replace function app.log_admin(p_actor uuid, p_target uuid, p_action text, p_detail jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.admin_log (actor_id, actor_email, target_id, target_email, action, detail)
  values (p_actor, (select email::text from auth.users where id = p_actor),
          p_target, (select email::text from auth.users where id = p_target),
          p_action, coalesce(p_detail, '{}'::jsonb));
$$;
revoke all on function app.log_admin(uuid, uuid, text, jsonb) from public, anon, authenticated;

create or replace function public.svc_admin_log(p_actor uuid, p_target uuid, p_action text, p_detail jsonb default '{}'::jsonb) returns void
language sql security definer set search_path = '' as $$ select app.log_admin(p_actor, p_target, p_action, p_detail); $$;
revoke all on function public.svc_admin_log(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.svc_admin_log(uuid, uuid, text, jsonb) to service_role;

-- ---------------------------------------------------------------- flags, strikes, notes
/**
 * Sets VIP and/or beta for a person (null leaves a flag as it is) and logs it. Turning VIP on clears the "+"
 * (vip_pending) and records who granted it and when ("grant_vip" when they had paid, else "set_vip").
 */
create or replace function app.set_flags(p_actor uuid, p_user uuid, p_vip boolean, p_beta boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old app.account_status;
begin
  insert into app.account_status (user_id) values (p_user) on conflict (user_id) do nothing;
  select * into v_old from app.account_status where user_id = p_user for update;
  if p_vip is not null and p_vip is distinct from v_old.is_vip then
    update app.account_status
       set is_vip = p_vip,
           vip_pending = false,
           vip_granted_at = case when p_vip then now() else vip_granted_at end,
           vip_granted_by = case when p_vip then p_actor else vip_granted_by end,
           updated_at = now()
     where user_id = p_user;
    perform app.log_admin(p_actor, p_user,
      case when p_vip and v_old.vip_pending then 'grant_vip' when p_vip then 'set_vip' else 'remove_vip' end,
      case when v_old.vip_paid_at is not null then jsonb_build_object('paidAt', v_old.vip_paid_at) else '{}'::jsonb end);
  elsif p_vip and v_old.vip_pending then
    -- Already VIP and paid again: just clear the "+".
    update app.account_status set vip_pending = false, updated_at = now() where user_id = p_user;
    perform app.log_admin(p_actor, p_user, 'grant_vip', jsonb_build_object('paidAt', v_old.vip_paid_at, 'alreadyVip', true));
  end if;
  if p_beta is not null and p_beta is distinct from v_old.is_beta then
    update app.account_status set is_beta = p_beta, updated_at = now() where user_id = p_user;
    perform app.log_admin(p_actor, p_user, case when p_beta then 'set_beta' else 'remove_beta' end);
  end if;
end;
$$;
revoke all on function app.set_flags(uuid, uuid, boolean, boolean) from public, anon, authenticated;

-- Edge Functions (manage-viewer "create" with the Beta / VIP toggles).
create or replace function public.svc_set_flags(p_actor uuid, p_user uuid, p_vip boolean, p_beta boolean) returns void
language sql security definer set search_path = '' as $$ select app.set_flags(p_actor, p_user, p_vip, p_beta); $$;
revoke all on function public.svc_set_flags(uuid, uuid, boolean, boolean) from public, anon, authenticated;
grant execute on function public.svc_set_flags(uuid, uuid, boolean, boolean) to service_role;

create or replace function app.require_manage(p_user uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can do that.' using errcode = '42501';
  end if;
  if not app.may_manage(auth.uid(), p_user) then
    raise exception 'Only the owner can change the owner or a co-owner.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.require_manage(uuid) from public, anon, authenticated;

create or replace function public.admin_set_flags(p_user uuid, p_vip boolean default null, p_beta boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_manage(p_user);
  perform app.set_flags(auth.uid(), p_user, p_vip, p_beta);
end;
$$;

/** Adds (p_delta > 0) or takes away (p_delta < 0) strikes, with an optional reason. Returns the new tally. */
create or replace function public.admin_strike(p_user uuid, p_delta int, p_reason text default null) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_new int;
  v_reason text := nullif(trim(left(p_reason, 300)), '');
begin
  perform app.require_manage(p_user);
  if p_delta is null or p_delta = 0 or abs(p_delta) > 10 then
    raise exception 'Add or remove 1 to 10 strikes at a time.' using errcode = '22023';
  end if;
  insert into app.account_status (user_id) values (p_user) on conflict (user_id) do nothing;
  update app.account_status set strikes = greatest(0, least(99, strikes + p_delta)), updated_at = now()
   where user_id = p_user returning strikes into v_new;
  perform app.log_admin(auth.uid(), p_user, case when p_delta > 0 then 'strike_add' else 'strike_remove' end,
    jsonb_strip_nulls(jsonb_build_object('change', p_delta, 'total', v_new, 'reason', v_reason)));
  return v_new;
end;
$$;

/** A private note about a person that only the owner and co-owners see (empty clears it). */
create or replace function public.admin_set_note(p_user uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_note text := nullif(trim(left(p_note, 1000)), '');
begin
  perform app.require_manage(p_user);
  insert into app.account_status (user_id, admin_note) values (p_user, v_note)
  on conflict (user_id) do update set admin_note = excluded.admin_note, updated_at = now();
  perform app.log_admin(auth.uid(), p_user, 'note', jsonb_build_object('cleared', v_note is null));
end;
$$;

revoke all on function public.admin_set_flags(uuid, boolean, boolean), public.admin_strike(uuid, int, text), public.admin_set_note(uuid, text) from public, anon;
grant execute on function public.admin_set_flags(uuid, boolean, boolean), public.admin_strike(uuid, int, text), public.admin_set_note(uuid, text) to authenticated;

-- ---------------------------------------------------------------- 3. records
/**
 * Everyone (owner, co-owners, members, waiting requests) with what the Records tab shows, plus people who were
 * removed (from the log). Usernames come from the profiles tables (migration 000040) when they exist.
 */
create or replace function public.get_records() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_rows jsonb;
  v_names jsonb := '{}'::jsonb;
  v_removed jsonb;
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can open Records.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(r order by r->>'sort', r->>'joinedAt'), '[]'::jsonb) into v_rows from (
    select jsonb_build_object(
      'userId', u.id,
      'email', u.email,
      'role', app.role_of(u.id),
      'sort', case app.role_of(u.id) when 'owner' then '0' when 'co_owner' then '1' when 'member' then '2' else '3' end,
      'name', coalesce(v.name, a.name),
      'joinedAt', u.created_at,
      'approvedAt', v.added_at,
      'lastSignInAt', u.last_sign_in_at,
      'lastUsedAt', (select max(d.last_active_at) from public.usage_days d where d.user_id = u.id),
      'activeMinutes', coalesce((select sum(d.active_minutes) from public.usage_days d where d.user_id = u.id), 0),
      'daysUsed', (select count(*) from public.usage_days d where d.user_id = u.id and d.active_minutes > 0),
      'requestNote', a.note,
      'isVip', coalesce(s.is_vip, false),
      'vipPending', coalesce(s.vip_pending, false),
      'vipPaidAt', s.vip_paid_at,
      'vipGrantedAt', s.vip_granted_at,
      'vipGrantedBy', (select g.email from auth.users g where g.id = s.vip_granted_by),
      'vipCancelledAt', s.vip_cancelled_at,
      'isBeta', coalesce(s.is_beta, false),
      'strikes', coalesce(s.strikes, 0),
      'note', s.admin_note,
      'canManage', app.may_manage(auth.uid(), u.id),
      'addedBy', (select l.actor_email from public.admin_log l where l.target_id = u.id and l.action in ('create', 'approve') order by l.at limit 1),
      'trackedAccounts', (select count(*) from public.tracked_accounts t where t.owner_id = u.id),
      'youtube', (select p.youtube_handle from public.performance_links p where p.owner_id = u.id),
      'saved', (select count(*) from public.saved_items sv where sv.owner_id = u.id),
      'feedback', (select count(*) from public.feedback f where f.user_id = u.id),
      'logCount', (select count(*) from public.admin_log l where l.target_id = u.id)
    ) as r
    from auth.users u
    left join app.viewer v on v.user_id = u.id
    left join app.access_requests a on a.user_id = u.id
    left join app.account_status s on s.user_id = u.id
    where app.role_of(u.id) is not null
  ) x;

  -- Usernames (current + every earlier one) once the profiles migration is in.
  if to_regclass('public.profiles') is not null and to_regclass('public.username_history') is not null then
    execute $q$
      select coalesce(jsonb_object_agg(id::text, jsonb_build_object('username', cur, 'usernames', names)), '{}'::jsonb) from (
        select u.id,
               (select p.username::text from public.profiles p where p.user_id = u.id) as cur,
               coalesce((select jsonb_agg(n order by first_at) from (
                   select n, min(at) as first_at from (
                     select h.old_username::text as n, h.changed_at as at from public.username_history h where h.user_id = u.id and h.old_username is not null
                     union all
                     select h.new_username::text, h.changed_at from public.username_history h where h.user_id = u.id and h.new_username is not null
                     union all
                     select p.username::text, p.updated_at from public.profiles p where p.user_id = u.id and p.username is not null
                   ) all_names group by n) ordered), '[]'::jsonb) as names
          from auth.users u
      ) t
    $q$ into v_names;
    select coalesce(jsonb_agg(r || coalesce(v_names -> (r->>'userId'), jsonb_build_object('username', null, 'usernames', '[]'::jsonb))), '[]'::jsonb)
      into v_rows from jsonb_array_elements(v_rows) r;
  end if;

  -- People who were removed: their last log entry keeps their email.
  select coalesce(jsonb_agg(jsonb_build_object('userId', l.target_id, 'email', l.target_email, 'removedAt', l.at, 'removedBy', l.actor_email,
                                               'action', l.action) order by l.at desc), '[]'::jsonb)
    into v_removed
    from public.admin_log l
   where l.action in ('remove', 'deny') and l.target_id is not null
     and not exists (select 1 from auth.users u where u.id = l.target_id);

  return jsonb_build_object('people', v_rows, 'removed', v_removed);
end;
$$;

/** The admin log, newest first: one person's (p_user) or everyone's. */
create or replace function public.get_admin_log(p_user uuid default null, p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can read the records.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'actor', l.actor_email, 'targetId', l.target_id,
                                                      'target', l.target_email, 'action', l.action, 'detail', l.detail) order by l.at desc, l.id desc)
                     from (select * from public.admin_log
                            where p_user is null or target_id = p_user
                            order by at desc, id desc limit least(greatest(coalesce(p_limit, 200), 1), 1000)) l), '[]'::jsonb);
end;
$$;

/** The signed-in person's own VIP / beta state (for the VIP button and special banners). */
create or replace function public.my_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'isVip', coalesce(s.is_vip, false), 'vipPending', coalesce(s.vip_pending, false), 'isBeta', coalesce(s.is_beta, false),
    'vipPaidAt', s.vip_paid_at, 'vipCancelledAt', s.vip_cancelled_at)
  from (select auth.uid() as id) me left join app.account_status s on s.user_id = me.id
  where (select app.is_owner()) or (select app.is_viewer());
$$;

revoke all on function public.get_records(), public.get_admin_log(uuid, int), public.my_status() from public, anon;
grant execute on function public.get_records(), public.get_admin_log(uuid, int), public.my_status() to authenticated;
