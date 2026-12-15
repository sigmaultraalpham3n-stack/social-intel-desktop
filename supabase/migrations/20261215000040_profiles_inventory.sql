-- Profiles, usernames, inventory, banner drops and themes (2026-12-15).
--
-- 1. public.profiles: one row per person: unique username (3-12 letters, numbers, . - _; no profanity; case-insensitive
--    unique), profile picture (small data URL made by the app), equipped banner and theme. Created on first use.
--    A person can change their username once every 14 days (their first pick doesn't start the clock); VIP has no limit.
-- 2. public.username_history: every username change, by the person or by an admin (with the reason sent to them).
-- 3. public.cosmetics: catalog of banners and themes (ids mirror packages/shared/src/cosmetics.ts).
-- 4. public.inventory: what each person owns. Rows are never deleted; a revoked item keeps its row with revoked_at,
--    so a later claim can't bring it back. An admin grant clears revoked_at.
-- 5. public.banner_drops: every 5 days each person gets 5 random banners from the 50, never the 5 from their last drop,
--    preferring ones they don't own yet. Handed out by my_profile() the first time the app asks in a new period.
-- 6. Themes: dark and light are free; free accounts unlock 10 more of their choice; VIP can use all of them.
--
-- VIP and beta status belong to the admin-records migration (20261215000050), read only through app.is_vip(uuid)
-- and app.is_beta(uuid). Stubs that return false are created here only if those functions don't exist yet, so running
-- the two migrations in either order is safe.
-- Admin tools write these tables through app.set_username / app.grant_item / app.revoke_item (service role or
-- security-definer callers that have checked app.is_admin() themselves).

-- ---------------------------------------------------------------- VIP / beta stubs (replaced by 000050)
do $do$
begin
  if to_regprocedure('app.is_vip(uuid)') is null then
    execute $f$create function app.is_vip(p_user uuid) returns boolean
      language sql stable security definer set search_path = '' as $b$ select false $b$$f$;
  end if;
  if to_regprocedure('app.is_beta(uuid)') is null then
    execute $f$create function app.is_beta(p_user uuid) returns boolean
      language sql stable security definer set search_path = '' as $b$ select false $b$$f$;
  end if;
end;
$do$;
revoke all on function app.is_vip(uuid), app.is_beta(uuid) from public, anon;
grant execute on function app.is_vip(uuid), app.is_beta(uuid) to authenticated, service_role;

-- Owner, co-owner or member (not a waiting login).
create or replace function app.is_person() returns boolean
language sql stable security definer set search_path = '' as $$
  select (select app.is_owner()) or (select app.is_viewer());
$$;
revoke all on function app.is_person from public, anon;
grant execute on function app.is_person to authenticated, service_role;

-- ---------------------------------------------------------------- 3. catalog
create table public.cosmetics (
  id text primary key check (id ~ '^(banner|theme)\.[a-z0-9-]+$'),
  kind text not null check (kind in ('banner', 'theme')),
  name text not null check (char_length(name) between 1 and 40),
  rarity text not null check (rarity in ('common', 'rare', 'epic', 'legendary', 'special')),
  source text not null check (source in ('drop', 'reward', 'special', 'free', 'unlock')),
  sort int not null default 0
);
alter table public.cosmetics enable row level security;
alter table public.cosmetics force row level security;
create policy cosmetics_read on public.cosmetics for select to authenticated using (true);
-- Read only for people: every change goes through the functions below.
revoke all on public.cosmetics from anon, authenticated;
grant select on public.cosmetics to authenticated;
grant all on public.cosmetics to service_role;

insert into public.cosmetics (id, kind, name, rarity, source, sort) values
  ('banner.01', 'banner', 'Aurora Waves', 'common', 'drop', 1),
  ('banner.02', 'banner', 'Sunset Waves', 'common', 'drop', 2),
  ('banner.03', 'banner', 'Ocean Waves', 'rare', 'drop', 3),
  ('banner.04', 'banner', 'Ember Waves', 'common', 'drop', 4),
  ('banner.05', 'banner', 'Mint Waves', 'common', 'drop', 5),
  ('banner.06', 'banner', 'Candy Waves', 'rare', 'drop', 6),
  ('banner.07', 'banner', 'Midnight Waves', 'common', 'drop', 7),
  ('banner.08', 'banner', 'Gold Waves', 'epic', 'drop', 8),
  ('banner.09', 'banner', 'Glacier Waves', 'rare', 'drop', 9),
  ('banner.10', 'banner', 'Volcano Waves', 'legendary', 'drop', 10),
  ('banner.11', 'banner', 'Aurora Grid', 'common', 'drop', 11),
  ('banner.12', 'banner', 'Sunset Grid', 'common', 'drop', 12),
  ('banner.13', 'banner', 'Ocean Grid', 'rare', 'drop', 13),
  ('banner.14', 'banner', 'Ember Grid', 'common', 'drop', 14),
  ('banner.15', 'banner', 'Mint Grid', 'epic', 'drop', 15),
  ('banner.16', 'banner', 'Candy Grid', 'rare', 'drop', 16),
  ('banner.17', 'banner', 'Midnight Grid', 'legendary', 'drop', 17),
  ('banner.18', 'banner', 'Gold Grid', 'common', 'drop', 18),
  ('banner.19', 'banner', 'Glacier Grid', 'common', 'drop', 19),
  ('banner.20', 'banner', 'Volcano Grid', 'rare', 'drop', 20),
  ('banner.21', 'banner', 'Aurora Rays', 'common', 'drop', 21),
  ('banner.22', 'banner', 'Sunset Rays', 'epic', 'drop', 22),
  ('banner.23', 'banner', 'Ocean Rays', 'rare', 'drop', 23),
  ('banner.24', 'banner', 'Ember Rays', 'legendary', 'drop', 24),
  ('banner.25', 'banner', 'Mint Rays', 'common', 'drop', 25),
  ('banner.26', 'banner', 'Candy Rays', 'common', 'drop', 26),
  ('banner.27', 'banner', 'Midnight Rays', 'rare', 'drop', 27),
  ('banner.28', 'banner', 'Gold Rays', 'common', 'drop', 28),
  ('banner.29', 'banner', 'Glacier Rays', 'common', 'drop', 29),
  ('banner.30', 'banner', 'Volcano Rays', 'rare', 'drop', 30),
  ('banner.31', 'banner', 'Aurora Orbs', 'legendary', 'drop', 31),
  ('banner.32', 'banner', 'Sunset Orbs', 'common', 'drop', 32),
  ('banner.33', 'banner', 'Ocean Orbs', 'common', 'drop', 33),
  ('banner.34', 'banner', 'Ember Orbs', 'rare', 'drop', 34),
  ('banner.35', 'banner', 'Mint Orbs', 'common', 'drop', 35),
  ('banner.36', 'banner', 'Candy Orbs', 'common', 'drop', 36),
  ('banner.37', 'banner', 'Midnight Orbs', 'rare', 'drop', 37),
  ('banner.38', 'banner', 'Gold Orbs', 'common', 'drop', 38),
  ('banner.39', 'banner', 'Glacier Orbs', 'epic', 'drop', 39),
  ('banner.40', 'banner', 'Volcano Orbs', 'rare', 'drop', 40),
  ('banner.41', 'banner', 'Aurora Peaks', 'rare', 'drop', 41),
  ('banner.42', 'banner', 'Sunset Peaks', 'common', 'drop', 42),
  ('banner.43', 'banner', 'Ocean Peaks', 'common', 'drop', 43),
  ('banner.44', 'banner', 'Ember Peaks', 'rare', 'drop', 44),
  ('banner.45', 'banner', 'Mint Peaks', 'common', 'drop', 45),
  ('banner.46', 'banner', 'Candy Peaks', 'epic', 'drop', 46),
  ('banner.47', 'banner', 'Midnight Peaks', 'rare', 'drop', 47),
  ('banner.48', 'banner', 'Gold Peaks', 'legendary', 'drop', 48),
  ('banner.49', 'banner', 'Glacier Peaks', 'common', 'drop', 49),
  ('banner.50', 'banner', 'Volcano Peaks', 'common', 'drop', 50),
  ('banner.owner', 'banner', 'Founder', 'special', 'special', 51),
  ('banner.coowner', 'banner', 'Co-owner', 'special', 'special', 52),
  ('banner.beta', 'banner', 'Beta Tester', 'special', 'special', 53),
  ('banner.vip', 'banner', 'VIP', 'special', 'special', 54),
  ('banner.lv10', 'banner', 'Oracle', 'epic', 'reward', 55),
  ('banner.lv20', 'banner', 'Legend', 'legendary', 'reward', 56),
  ('banner.lv50', 'banner', 'Trendscope Elite', 'legendary', 'reward', 57),
  ('banner.streak30', 'banner', 'Unstoppable', 'epic', 'reward', 58),
  ('banner.days100', 'banner', 'Century', 'epic', 'reward', 59),
  ('banner.lifer', 'banner', 'Lifer', 'legendary', 'reward', 60),
  ('banner.curator', 'banner', 'Curator', 'rare', 'reward', 61),
  ('banner.voice', 'banner', 'Insider', 'rare', 'reward', 62),
  ('banner.complete', 'banner', 'Completionist', 'legendary', 'reward', 63),
  ('theme.dark', 'theme', 'Trendscope Dark', 'common', 'free', 64),
  ('theme.light', 'theme', 'Trendscope Light', 'common', 'free', 65),
  ('theme.carbonite', 'theme', 'Carbonite', 'rare', 'unlock', 66),
  ('theme.midnight-ink', 'theme', 'Midnight Ink', 'rare', 'unlock', 67),
  ('theme.neon-arcade', 'theme', 'Neon Arcade', 'rare', 'unlock', 68),
  ('theme.forest-floor', 'theme', 'Forest Floor', 'rare', 'unlock', 69),
  ('theme.desert-dusk', 'theme', 'Desert Dusk', 'rare', 'unlock', 70),
  ('theme.ocean-deep', 'theme', 'Ocean Deep', 'rare', 'unlock', 71),
  ('theme.rose-quartz', 'theme', 'Rose Quartz', 'rare', 'unlock', 72),
  ('theme.matcha', 'theme', 'Matcha', 'rare', 'unlock', 73),
  ('theme.lavender-haze', 'theme', 'Lavender Haze', 'rare', 'unlock', 74),
  ('theme.paper', 'theme', 'Paper', 'rare', 'unlock', 75),
  ('theme.terminal', 'theme', 'Terminal', 'rare', 'unlock', 76),
  ('theme.cyber-yellow', 'theme', 'Cyber Yellow', 'rare', 'unlock', 77),
  ('theme.sakura-night', 'theme', 'Sakura Night', 'rare', 'unlock', 78),
  ('theme.ember', 'theme', 'Ember', 'rare', 'unlock', 79),
  ('theme.arctic', 'theme', 'Arctic', 'rare', 'unlock', 80),
  ('theme.mocha', 'theme', 'Mocha', 'rare', 'unlock', 81),
  ('theme.grape-soda', 'theme', 'Grape Soda', 'rare', 'unlock', 82),
  ('theme.lemonade', 'theme', 'Lemonade', 'rare', 'unlock', 83),
  ('theme.slate', 'theme', 'Slate', 'rare', 'unlock', 84),
  ('theme.vaporwave', 'theme', 'Vaporwave', 'rare', 'unlock', 85),
  ('theme.retro-console', 'theme', 'Retro Console', 'rare', 'unlock', 86),
  ('theme.mint-chip', 'theme', 'Mint Chip', 'rare', 'unlock', 87),
  ('theme.royal', 'theme', 'Royal', 'rare', 'unlock', 88),
  ('theme.blood-moon', 'theme', 'Blood Moon', 'rare', 'unlock', 89),
  ('theme.seafoam', 'theme', 'Seafoam', 'rare', 'unlock', 90),
  ('theme.peach', 'theme', 'Peach', 'rare', 'unlock', 91),
  ('theme.galaxy', 'theme', 'Galaxy', 'rare', 'unlock', 92),
  ('theme.monochrome', 'theme', 'Monochrome', 'rare', 'unlock', 93),
  ('theme.honey', 'theme', 'Honey', 'rare', 'unlock', 94),
  ('theme.coral-reef', 'theme', 'Coral Reef', 'rare', 'unlock', 95),
  ('theme.fjord', 'theme', 'Fjord', 'rare', 'unlock', 96),
  ('theme.solar-flare', 'theme', 'Solar Flare', 'rare', 'unlock', 97)
on conflict (id) do update set kind = excluded.kind, name = excluded.name, rarity = excluded.rarity, source = excluded.source, sort = excluded.sort;

-- ---------------------------------------------------------------- 1. profiles
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text check (username is null or username ~ '^[A-Za-z0-9._-]{3,12}$'),
  -- Last change the person made themselves (null until their second pick): the 14-day clock.
  username_changed_at timestamptz,
  avatar text check (avatar is null or (char_length(avatar) <= 200000 and avatar ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
  banner_id text references public.cosmetics (id),
  theme_id text references public.cosmetics (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_username_unique on public.profiles (lower(username)) where username is not null;
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
create policy profiles_read on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));
-- Read only for people: every change goes through the functions below.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant all on public.profiles to service_role;

-- ---------------------------------------------------------------- 2. username history
create table public.username_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  old_username text,
  new_username text not null,
  changed_at timestamptz not null default now(),
  changed_by uuid references auth.users (id) on delete set null,
  reason text check (reason is null or char_length(reason) <= 500)
);
create index username_history_user on public.username_history (user_id, changed_at desc);
alter table public.username_history enable row level security;
alter table public.username_history force row level security;
create policy username_history_read on public.username_history for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));
-- Read only for people: every change goes through the functions below.
revoke all on public.username_history from anon, authenticated;
grant select on public.username_history to authenticated;
grant all on public.username_history to service_role;

-- ---------------------------------------------------------------- 4. inventory
create table public.inventory (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  item_id text not null references public.cosmetics (id),
  kind text not null check (kind in ('banner', 'theme')),
  source text not null check (source in ('drop', 'reward', 'special', 'unlock', 'admin')),
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  unique (user_id, item_id)
);
alter table public.inventory enable row level security;
alter table public.inventory force row level security;
create policy inventory_read on public.inventory for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));
-- Read only for people: every change goes through the functions below.
revoke all on public.inventory from anon, authenticated;
grant select on public.inventory to authenticated;
grant all on public.inventory to service_role;

-- ---------------------------------------------------------------- 5. banner drops
create table public.banner_drops (
  user_id uuid not null references auth.users (id) on delete cascade,
  period int not null,
  banner_ids text[] not null,
  created_at timestamptz not null default now(),
  primary key (user_id, period)
);
alter table public.banner_drops enable row level security;
alter table public.banner_drops force row level security;
create policy banner_drops_read on public.banner_drops for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));
-- Read only for people: every change goes through the functions below.
revoke all on public.banner_drops from anon, authenticated;
grant select on public.banner_drops to authenticated;
grant all on public.banner_drops to service_role;

-- 5-day periods counted from 1970-01-01 UTC: every person's drop turns over at the same moment.
create or replace function app.drop_period(p_at timestamptz default now()) returns int
language sql immutable set search_path = '' as $$
  select floor(extract(epoch from p_at) / (5 * 86400))::int;
$$;

-- ---------------------------------------------------------------- username rules (same lists as packages/shared/src/profile.ts)
create or replace function app.username_problem(p_name text) returns text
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
  if char_length(v_name) > 12 then return 'Use at most 12 characters.'; end if;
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

create or replace function app.username_ok(p_name text) returns boolean
language sql immutable set search_path = '' as $$
  select app.username_problem(p_name) is null;
$$;

create or replace function app.ensure_profile(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  insert into public.profiles (user_id) values (p_user) on conflict (user_id) do nothing;
$$;

-- Sets a username (format, profanity, uniqueness). No 14-day check here: set_my_username does that for the person
-- themselves; admins call this directly. Returns null when done, otherwise the reason it was refused.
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
  if exists (select 1 from public.profiles where lower(username) = lower(v_name) and user_id <> p_user) then
    return 'That username is taken.';
  end if;
  update public.profiles
     set username = v_name,
         -- Only the person's own changes start the 14-day clock, and not their very first pick.
         username_changed_at = case when p_by = p_user and v_old is not null then now() else username_changed_at end,
         updated_at = now()
   where user_id = p_user;
  insert into public.username_history (user_id, old_username, new_username, changed_by, reason)
  values (p_user, v_old, v_name, p_by, nullif(btrim(coalesce(p_reason, '')), ''));
  return null;
exception when unique_violation then
  return 'That username is taken.';
end;
$$;

-- Adds an item (or brings back a revoked one) for an admin or the server. Returns false for unknown items.
create or replace function app.grant_item(p_user uuid, p_item text, p_source text default 'admin', p_by uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_kind text;
begin
  select kind into v_kind from public.cosmetics where id = p_item;
  if v_kind is null then return false; end if;
  insert into public.inventory (user_id, item_id, kind, source, granted_by)
  values (p_user, p_item, v_kind, p_source, p_by)
  on conflict (user_id, item_id) do update
    set revoked_at = null, revoked_by = null, source = excluded.source, granted_by = excluded.granted_by, granted_at = now()
    where public.inventory.revoked_at is not null;
  return true;
end;
$$;

-- Takes an item away (kept as a revoked row). Unequips it if it was in use.
create or replace function app.revoke_item(p_user uuid, p_item text, p_by uuid default null) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update public.inventory set revoked_at = now(), revoked_by = p_by
   where user_id = p_user and item_id = p_item and revoked_at is null;
  if not found then return false; end if;
  update public.profiles set banner_id = null, updated_at = now() where user_id = p_user and banner_id = p_item;
  update public.profiles set theme_id = null, updated_at = now() where user_id = p_user and theme_id = p_item;
  return true;
end;
$$;

-- Adds a grant only if the person never had the item (a revoked item stays revoked).
create or replace function app.grant_once(p_user uuid, p_item text, p_source text) returns void
language sql security definer set search_path = '' as $$
  insert into public.inventory (user_id, item_id, kind, source)
  select p_user, c.id, c.kind, p_source from public.cosmetics c where c.id = p_item
  on conflict (user_id, item_id) do nothing;
$$;

revoke all on function app.username_problem, app.username_ok, app.ensure_profile, app.set_username, app.grant_item, app.revoke_item,
  app.grant_once, app.drop_period from public, anon, authenticated;
grant execute on function app.username_problem, app.username_ok, app.ensure_profile, app.set_username, app.grant_item, app.revoke_item,
  app.grant_once, app.drop_period to service_role;

-- This period's banner drop for a person: made the first time it's asked for, then returned as is.
create or replace function app.banner_drop(p_user uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_period int := app.drop_period();
  v_ids text[];
  v_prev text[];
  b text;
begin
  select banner_ids into v_ids from public.banner_drops where user_id = p_user and period = v_period;
  if v_ids is not null then return v_ids; end if;
  select banner_ids into v_prev from public.banner_drops where user_id = p_user order by period desc limit 1;
  select array_agg(id) into v_ids from (
    select c.id from public.cosmetics c
     where c.kind = 'banner' and c.source = 'drop' and not (c.id = any(coalesce(v_prev, '{}'::text[])))
     order by exists (select 1 from public.inventory i where i.user_id = p_user and i.item_id = c.id), random()
     limit 5
  ) pick;
  insert into public.banner_drops (user_id, period, banner_ids) values (p_user, v_period, v_ids)
  on conflict (user_id, period) do nothing;
  if not found then
    select banner_ids into v_ids from public.banner_drops where user_id = p_user and period = v_period;
    return v_ids;
  end if;
  foreach b in array v_ids loop perform app.grant_once(p_user, b, 'drop'); end loop;
  return v_ids;
end;
$$;
revoke all on function app.banner_drop from public, anon, authenticated;
grant execute on function app.banner_drop to service_role;

-- ---------------------------------------------------------------- app RPCs (the signed-in person, about themselves)

-- Everything the app needs for the profile, banners and themes. Creates the profile, hands out this period's banner
-- drop and the special banners the account has earned (owner, co-owner, beta, VIP). Null for waiting logins.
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
  if v_beta then perform app.grant_once(v_uid, 'banner.beta', 'special'); end if;
  if v_vip then perform app.grant_once(v_uid, 'banner.vip', 'special'); end if;
  v_drop := app.banner_drop(v_uid);
  select * into p from public.profiles where user_id = v_uid;
  return jsonb_build_object(
    'username', p.username,
    'usernameChangedAt', p.username_changed_at,
    'nextUsernameChangeAt', case when v_vip or p.username_changed_at is null then null else p.username_changed_at + interval '14 days' end,
    'avatar', p.avatar,
    'bannerId', p.banner_id,
    'themeId', p.theme_id,
    'isVip', v_vip,
    'isBeta', v_beta,
    'inventory', coalesce((select jsonb_agg(jsonb_build_object('itemId', i.item_id, 'kind', i.kind, 'source', i.source, 'grantedAt', i.granted_at) order by i.granted_at)
                            from public.inventory i where i.user_id = v_uid and i.revoked_at is null), '[]'),
    'drop', jsonb_build_object('bannerIds', to_jsonb(v_drop),
                               'startedAt', to_timestamp(v_period::bigint * 5 * 86400),
                               'nextAt', to_timestamp((v_period::bigint + 1) * 5 * 86400)),
    'themeUnlocksLeft', case when v_vip then null else greatest(0, 10 - (select count(*) from public.inventory i
                          where i.user_id = v_uid and i.kind = 'theme' and i.source = 'unlock' and i.revoked_at is null))::int end
  );
end;
$$;

-- Returns null when done, otherwise why not.
create or replace function public.set_my_username(p_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_changed timestamptz;
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  select username_changed_at into v_changed from public.profiles where user_id = v_uid;
  if v_changed is not null and v_changed > now() - interval '14 days' and not app.is_vip(v_uid) then
    return 'You can change your username again on ' || to_char(v_changed + interval '14 days', 'FMMonth FMDD') || '. VIP can change it any time.';
  end if;
  return app.set_username(v_uid, p_name, v_uid, null);
end;
$$;

-- Profile picture as a small data URL (the app resizes it to 160 x 160). Null removes it.
create or replace function public.set_my_avatar(p_avatar text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  update public.profiles set avatar = p_avatar, updated_at = now() where user_id = v_uid;
  return null;
exception when check_violation then
  return 'That picture is too big or not a PNG, JPEG or WebP image.';
end;
$$;

-- Wear a banner you own (null takes it off).
create or replace function public.equip_banner(p_banner text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  if p_banner is not null and not exists (select 1 from public.inventory where user_id = v_uid and item_id = p_banner and kind = 'banner' and revoked_at is null) then
    return 'You don''t own that banner.';
  end if;
  update public.profiles set banner_id = p_banner, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;

-- Free accounts: unlock one of the 10 theme picks for good. VIP doesn't need to (all themes are open).
create or replace function public.unlock_theme(p_theme text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_used int;
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  if not exists (select 1 from public.cosmetics where id = p_theme and kind = 'theme' and source = 'unlock') then return 'Unknown theme.'; end if;
  if exists (select 1 from public.inventory where user_id = v_uid and item_id = p_theme and revoked_at is null) then return null; end if;
  if app.is_vip(v_uid) then return null; end if;
  perform pg_advisory_xact_lock(hashtext('unlock_theme:' || v_uid::text));
  select count(*) into v_used from public.inventory where user_id = v_uid and kind = 'theme' and source = 'unlock' and revoked_at is null;
  if v_used >= 10 then return 'You''ve used all 10 theme unlocks. VIP unlocks every theme.'; end if;
  perform app.grant_item(v_uid, p_theme, 'unlock', v_uid);
  return null;
end;
$$;

-- Use a theme: a free one, one you own, or any with VIP. Null goes back to the default.
create or replace function public.set_my_theme(p_theme text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  if p_theme is not null and not (
       exists (select 1 from public.cosmetics where id = p_theme and kind = 'theme' and source = 'free')
    or exists (select 1 from public.inventory where user_id = v_uid and item_id = p_theme and kind = 'theme' and revoked_at is null)
    or (app.is_vip(v_uid) and exists (select 1 from public.cosmetics where id = p_theme and kind = 'theme'))) then
    return 'Unlock that theme first.';
  end if;
  update public.profiles set theme_id = p_theme, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;

-- The app claims reward banners once their achievement is done (achievements are counted in the app). Only reward
-- banners can be claimed this way, and one taken away by an admin stays away. Returns how many were added.
create or replace function public.claim_rewards(p_items text[]) returns int
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_before int;
  v_after int;
  b text;
begin
  if v_uid is null or not (select app.is_person()) then return 0; end if;
  select count(*) into v_before from public.inventory where user_id = v_uid;
  foreach b in array coalesce(p_items[1:50], '{}') loop
    if exists (select 1 from public.cosmetics where id = b and source = 'reward') then
      perform app.grant_once(v_uid, b, 'reward');
    end if;
  end loop;
  select count(*) into v_after from public.inventory where user_id = v_uid;
  return v_after - v_before;
end;
$$;

revoke all on function public.my_profile, public.set_my_username, public.set_my_avatar, public.equip_banner, public.unlock_theme,
  public.set_my_theme, public.claim_rewards from public, anon;
grant execute on function public.my_profile, public.set_my_username, public.set_my_avatar, public.equip_banner, public.unlock_theme,
  public.set_my_theme, public.claim_rewards to authenticated, service_role;
