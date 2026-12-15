-- Unique @ handles (2026-12-15, thread "Build profile, handle and achievement upgrades").
--
-- Jackson: everyone gets their own @ (their account handle), unique to one account (ignoring upper/lower case),
-- at most 16 characters: letters, numbers and . - _ only. It can be changed once a month, in Settings. The display
-- username (Lifetime profile) is separate and is no longer unique: two people can share a display name.
--
-- 1. profiles.handle + handle_changed_at; unique index on lower(handle). The username unique index is dropped.
-- 2. app.name_problem(name, max): the username rules with a length limit; username_problem = name_problem(.., 12),
--    handle_problem = name_problem(.., 16). Same profanity / reserved lists (packages/shared/src/profile.ts).
-- 3. Everyone gets a handle automatically (from their username, else their email before the @, plus digits if
--    taken): existing profiles and logins now, new people the first time their profile is made.
-- 4. public.set_my_handle(text): the person's own change. Their first change of the automatic one is free, then
--    30 days between changes for everyone. Returns why it was refused, or null.
-- 5. my_profile() also returns handle and nextHandleChangeAt.

alter table public.profiles
  add column if not exists handle text check (handle is null or handle ~ '^[A-Za-z0-9._-]{3,16}$'),
  add column if not exists handle_changed_at timestamptz;
create unique index if not exists profiles_handle_unique on public.profiles (lower(handle)) where handle is not null;
drop index if exists public.profiles_username_unique;

-- ---------------------------------------------------------------- 2. rules
create or replace function app.name_problem(p_name text, p_max int) returns text
language plpgsql immutable set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_plain text;
  v_norm text;
  v_any text[] := array['fuck', 'fuk', 'fck', 'shit', 'bitch', 'cunt', 'nigg', 'fag', 'whore', 'slut', 'dick', 'pussy', 'porn', 'nazi', 'hitler', 'retard', 'twat', 'bastard', 'asshole', 'jizz', 'penis', 'vagina', 'dildo', 'boob', 'tits', 'milf', 'kkk', 'chink', 'kike', 'tranny'];
  v_exact text[] := array['ass', 'arse', 'crap', 'damn', 'hell', 'piss', 'sex', 'sexy', 'nude', 'nudes', 'hoe', 'hoes', 'thot', 'anal', 'cum', 'cock', 'coon', 'spic', 'rape', 'raped', 'rapist', 'wank', 'kys'];
  v_reserved text[] := array['owner', 'admin', 'administrator', 'coowner', 'moderator', 'mod', 'staff', 'support', 'trendscope', 'socialintel', 'system', 'official', 'null', 'undefined'];
  w text;
begin
  if char_length(v_name) < 3 then return 'Use at least 3 characters.'; end if;
  if char_length(v_name) > p_max then return 'Use at most ' || p_max || ' characters.'; end if;
  if v_name !~ '^[A-Za-z0-9._-]+$' then return 'Only letters, numbers and . - _ are allowed.'; end if;
  if v_name !~ '[A-Za-z0-9]' then return 'Include at least one letter or number.'; end if;
  v_plain := regexp_replace(lower(v_name), '[._-]', '', 'g');
  v_norm := translate(v_plain, '01345789', 'oieastbg');
  if v_plain = any(v_reserved) or v_norm = any(v_reserved) then return 'That name is reserved.'; end if;
  foreach w in array v_any loop
    if position(w in v_norm) > 0 or position(w in v_plain) > 0 then return 'That name isn''t allowed. Please pick something else.'; end if;
  end loop;
  if v_norm = any(v_exact) or v_plain = any(v_exact) then return 'That name isn''t allowed. Please pick something else.'; end if;
  return null;
end;
$$;
create or replace function app.username_problem(p_name text) returns text
language sql immutable set search_path = '' as $$ select app.name_problem(p_name, 12); $$;
create or replace function app.handle_problem(p_name text) returns text
language sql immutable set search_path = '' as $$ select app.name_problem(p_name, 16); $$;

-- Display usernames are no longer unique (Jackson 2026-12-15); everything else about them stays the same.
create or replace function app.set_username(p_user uuid, p_name text, p_by uuid, p_reason text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_problem text := app.username_problem(v_name);
  v_old text;
begin
  if v_problem is not null then return v_problem; end if;
  perform app.ensure_profile(p_user);
  select username into v_old from public.profiles where user_id = p_user for update;
  if v_old = v_name then return null; end if;
  update public.profiles
     set username = v_name,
         -- Only the person's own changes start the 14-day clock, and not their very first pick.
         username_changed_at = case when p_by = p_user and v_old is not null then now() else username_changed_at end,
         updated_at = now()
   where user_id = p_user;
  insert into public.username_history (user_id, old_username, new_username, changed_by, reason)
  values (p_user, v_old, v_name, p_by, nullif(btrim(coalesce(p_reason, '')), ''));
  return null;
end;
$$;

-- ---------------------------------------------------------------- 3. automatic handles
-- A free handle built from p_seed: unusable characters dropped, cut to 12, "user" if nothing usable is left,
-- then digits added until nobody has it.
create or replace function app.pick_handle(p_seed text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_base text := left(regexp_replace(regexp_replace(coalesce(p_seed, ''), '[^A-Za-z0-9._-]', '', 'g'), '^[._-]+|[._-]+$', '', 'g'), 12);
  v_try text;
  i int := 0;
begin
  if app.handle_problem(v_base) is not null then v_base := 'user'; end if;
  v_try := v_base;
  loop
    if app.handle_problem(v_try) is null
       and not exists (select 1 from public.profiles where lower(handle) = lower(v_try)) then
      return v_try;
    end if;
    i := i + 1;
    v_try := v_base || case when i < 20 then (i + 1)::text else (floor(random() * 9000) + 1000)::int::text end;
  end loop;
end;
$$;

create or replace function app.ensure_profile(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_seed text;
begin
  insert into public.profiles (user_id) values (p_user) on conflict (user_id) do nothing;
  if exists (select 1 from public.profiles where user_id = p_user and handle is null) then
    select coalesce(p.username, split_part(u.email, '@', 1)) into v_seed
      from public.profiles p left join auth.users u on u.id = p.user_id where p.user_id = p_user;
    for attempt in 1..5 loop
      begin
        update public.profiles set handle = app.pick_handle(v_seed) where user_id = p_user and handle is null;
        exit;
      exception when unique_violation then
        null; -- someone took it at the same moment: pick again
      end;
    end loop;
  end if;
end;
$$;

-- Backfill: every existing profile, plus every login that has a role but no profile yet.
do $$
declare r record;
begin
  for r in
    select p.user_id from public.profiles p where p.handle is null
    union
    select u.id from auth.users u
     where not exists (select 1 from public.profiles p where p.user_id = u.id)
       and (exists (select 1 from app.viewer v where v.user_id = u.id)
            or exists (select 1 from app.owner o where o.user_id = u.id))
  loop
    perform app.ensure_profile(r.user_id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------- 4. changing your @
create or replace function app.set_handle(p_user uuid, p_handle text, p_by uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(regexp_replace(coalesce(p_handle, ''), '^@', ''));
  v_problem text := app.handle_problem(v_name);
  v_old text;
begin
  if v_problem is not null then return v_problem; end if;
  perform app.ensure_profile(p_user);
  select handle into v_old from public.profiles where user_id = p_user for update;
  if v_old = v_name then return null; end if;
  if exists (select 1 from public.profiles where lower(handle) = lower(v_name) and user_id <> p_user) then
    return 'That @ is taken.';
  end if;
  update public.profiles
     set handle = v_name,
         handle_changed_at = case when p_by = p_user then now() else handle_changed_at end,
         updated_at = now()
   where user_id = p_user;
  return null;
exception when unique_violation then
  return 'That @ is taken.';
end;
$$;

create or replace function public.set_my_handle(p_handle text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_changed timestamptz;
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  select handle_changed_at into v_changed from public.profiles where user_id = v_uid;
  if v_changed is not null and v_changed > now() - interval '30 days' then
    return 'You can change your @ again on ' || to_char(v_changed + interval '30 days', 'FMMonth FMDD') || '.';
  end if;
  return app.set_handle(v_uid, p_handle, v_uid);
end;
$$;

revoke all on function app.name_problem, app.handle_problem, app.pick_handle, app.set_handle from public, anon, authenticated;
grant execute on function app.name_problem, app.handle_problem, app.pick_handle, app.set_handle to service_role;
revoke all on function public.set_my_handle from public, anon;
grant execute on function public.set_my_handle to authenticated, service_role;

-- ---------------------------------------------------------------- 5. my_profile with the handle
create or replace function public.my_profile() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_vip boolean;
  v_beta boolean;
  v_drop text[];
  v_period int := app.drop_period();
  p public.profiles;
begin
  if v_uid is null or not (select app.is_person()) then return null; end if;
  perform app.ensure_profile(v_uid);
  v_vip := app.is_vip(v_uid);
  v_beta := app.is_beta(v_uid);
  if (select app.is_owner()) then perform app.grant_once(v_uid, 'banner.owner', 'special'); end if;
  if (select app.is_co_owner()) then perform app.grant_once(v_uid, 'banner.coowner', 'special'); end if;
  -- Beta / VIP banners as real items only for people who have the flag (admins have them through their role).
  if not app.perks_by_role(v_uid) then
    if v_beta then perform app.grant_once(v_uid, 'banner.beta', 'special'); end if;
    if v_vip then perform app.grant_once(v_uid, 'banner.vip', 'special'); end if;
  end if;
  v_drop := app.banner_drop(v_uid);
  select * into p from public.profiles where user_id = v_uid;
  return jsonb_build_object(
    'username', p.username,
    'handle', p.handle,
    'nextHandleChangeAt', case when p.handle_changed_at is null then null else p.handle_changed_at + interval '30 days' end,
    'usernameChangedAt', p.username_changed_at,
    'nextUsernameChangeAt', case when v_vip or p.username_changed_at is null then null else p.username_changed_at + interval '14 days' end,
    'avatar', p.avatar,
    'bannerId', p.banner_id,
    'themeId', p.theme_id,
    'isVip', v_vip,
    'isBeta', v_beta,
    'perksByRole', app.perks_by_role(v_uid),
    'inventory', app.owned_items(v_uid),
    'drop', jsonb_build_object('bannerIds', to_jsonb(v_drop),
                               'startedAt', to_timestamp(v_period::bigint * 5 * 86400),
                               'nextAt', to_timestamp((v_period::bigint + 1) * 5 * 86400)),
    'themeUnlocksLeft', case when v_vip then null else greatest(0, 10 - (select count(*) from public.inventory i
                          where i.user_id = v_uid and i.kind = 'theme' and i.source = 'unlock' and i.revoked_at is null))::int end
  );
end;
$$;

revoke all on function public.my_profile from public, anon;
grant execute on function public.my_profile to authenticated, service_role;
