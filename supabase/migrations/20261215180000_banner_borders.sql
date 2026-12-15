-- Animated profile banner borders (2026-12-15, thread "Build profile, handle and achievement upgrades").
--
-- Jackson: 20 custom animated borders in different styles that match banners and themes. Same process as banners,
-- but 4 free per week, never the same ones as the week before. Kept forever once dropped. The owner and co-owners
-- own every border through their role (app.owned_items). Catalog = packages/shared/src/cosmetics.ts DROP_BORDERS.
--
-- Weeks start Monday 00:00 UTC (app.border_week). Rows in public.border_drops like public.banner_drops.

insert into public.cosmetics (id, kind, name, rarity, source, sort) values
  ('border.neon-arcade', 'border', 'Neon Arcade', 'rare', 'drop', 400),
  ('border.galaxy-spin', 'border', 'Galaxy Spin', 'epic', 'drop', 401),
  ('border.vaporwave', 'border', 'Vaporwave', 'rare', 'drop', 402),
  ('border.matcha', 'border', 'Matcha', 'common', 'drop', 403),
  ('border.carbonite', 'border', 'Carbonite', 'common', 'drop', 404),
  ('border.midnight-ink', 'border', 'Midnight Ink', 'common', 'drop', 405),
  ('border.solar-flare', 'border', 'Solar Flare', 'epic', 'drop', 406),
  ('border.aurora', 'border', 'Aurora', 'epic', 'drop', 407),
  ('border.prism', 'border', 'Prism', 'legendary', 'drop', 408),
  ('border.ember', 'border', 'Ember', 'rare', 'drop', 409),
  ('border.frostbite', 'border', 'Frostbite', 'rare', 'drop', 410),
  ('border.royal', 'border', 'Royal', 'epic', 'drop', 411),
  ('border.coral-reef', 'border', 'Coral Reef', 'common', 'drop', 412),
  ('border.circuit', 'border', 'Circuit', 'rare', 'drop', 413),
  ('border.comet-trail', 'border', 'Comet Trail', 'legendary', 'drop', 414),
  ('border.honey', 'border', 'Honey', 'common', 'drop', 415),
  ('border.fjord', 'border', 'Fjord', 'common', 'drop', 416),
  ('border.toxic', 'border', 'Toxic', 'rare', 'drop', 417),
  ('border.sakura', 'border', 'Sakura', 'rare', 'drop', 418),
  ('border.glitch', 'border', 'Glitch', 'epic', 'drop', 419)

on conflict (id) do update set kind = excluded.kind, name = excluded.name, rarity = excluded.rarity, source = excluded.source, sort = excluded.sort;

alter table public.profiles add column if not exists border_id text references public.cosmetics (id);

create table if not exists public.border_drops (
  user_id uuid not null references auth.users (id) on delete cascade,
  week int not null,
  border_ids text[] not null,
  created_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.border_drops enable row level security;
alter table public.border_drops force row level security;
create policy border_drops_read on public.border_drops for select to authenticated
  using (user_id = (select auth.uid()) or (select app.is_admin()));
revoke all on public.border_drops from anon, authenticated;
grant select on public.border_drops to authenticated;
grant all on public.border_drops to service_role;

-- Monday-aligned week number (1970-01-05 was a Monday, 4 days after the epoch).
create or replace function app.border_week(p_at timestamptz default now()) returns int
language sql immutable set search_path = '' as $$
  select floor((extract(epoch from p_at) - 4 * 86400) / (7 * 86400))::int;
$$;

-- This week's 4 borders for a person: made the first time it's asked for, never one from their previous drop,
-- preferring ones they don't own yet. Each is added to their inventory for good.
create or replace function app.border_drop(p_user uuid) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_week int := app.border_week();
  v_ids text[];
  v_prev text[];
  b text;
begin
  select border_ids into v_ids from public.border_drops where user_id = p_user and week = v_week;
  if v_ids is not null then return v_ids; end if;
  select border_ids into v_prev from public.border_drops where user_id = p_user order by week desc limit 1;
  select array_agg(id) into v_ids from (
    select c.id from public.cosmetics c
     where c.kind = 'border' and c.source = 'drop' and not (c.id = any(coalesce(v_prev, '{}'::text[])))
     order by exists (select 1 from public.inventory i where i.user_id = p_user and i.item_id = c.id), random()
     limit 4
  ) pick;
  insert into public.border_drops (user_id, week, border_ids) values (p_user, v_week, coalesce(v_ids, '{}'))
  on conflict (user_id, week) do nothing;
  if not found then
    select border_ids into v_ids from public.border_drops where user_id = p_user and week = v_week;
    return v_ids;
  end if;
  foreach b in array coalesce(v_ids, '{}') loop perform app.grant_once(p_user, b, 'drop'); end loop;
  return v_ids;
end;
$$;
revoke all on function app.border_week, app.border_drop from public, anon, authenticated;
grant execute on function app.border_week, app.border_drop to service_role;

create or replace function public.equip_border(p_border text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  if p_border is not null and not (app.owns_item(v_uid, p_border) and exists (select 1 from public.cosmetics c where c.id = p_border and c.kind = 'border')) then
    return 'You don''t own that border.';
  end if;
  update public.profiles set border_id = p_border, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;
revoke all on function public.equip_border from public, anon;
grant execute on function public.equip_border to authenticated, service_role;

-- my_profile with the worn border and this week's border drop.
create or replace function public.my_profile() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_vip boolean;
  v_beta boolean;
  v_drop text[];
  v_borders text[];
  v_week int := app.border_week();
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
  v_borders := app.border_drop(v_uid);
  select * into p from public.profiles where user_id = v_uid;
  return jsonb_build_object(
    'username', p.username,
    'handle', p.handle,
    'nextHandleChangeAt', case when p.handle_changed_at is null then null else p.handle_changed_at + interval '30 days' end,
    'usernameChangedAt', p.username_changed_at,
    'nextUsernameChangeAt', case when v_vip or p.username_changed_at is null then null else p.username_changed_at + interval '14 days' end,
    'avatar', p.avatar,
    'tags', to_jsonb(coalesce((select array_agg(t order by o) from unnest(p.tags) with ordinality u(t, o) where app.owns_item(v_uid, t)), '{}'::text[])),
    'bannerId', p.banner_id,
    -- VIP photo banner: kept while VIP lapses, shown again when VIP comes back.
    'customBanner', case when v_vip then p.custom_banner end,
    'borderId', case when p.border_id is not null and app.owns_item(v_uid, p.border_id) then p.border_id end,
    'borderDrop', jsonb_build_object('borderIds', to_jsonb(v_borders),
                                     'startedAt', to_timestamp(v_week::bigint * 7 * 86400 + 4 * 86400),
                                     'nextAt', to_timestamp((v_week::bigint + 1) * 7 * 86400 + 4 * 86400)),
    'customBannerOn', v_vip and p.custom_banner_on and p.custom_banner is not null,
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

-- Owner lock (migration 000080): nobody else can write the owner's border drops either.
drop trigger if exists guard_owner_row on public.border_drops;
create trigger guard_owner_row before insert or update or delete on public.border_drops for each row execute function app.guard_owner_row();
