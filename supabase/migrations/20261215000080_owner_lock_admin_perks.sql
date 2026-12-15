-- Owner lock, admin perks and bulk item grants (2026-12-15, app 0.3.2). Needs 000040, 000050, 000052, 000060.
--
-- 1. Owner lock. The owner shows in Records and Settings > People like everyone else, but nobody except the owner can
--    change anything about the owner's account. The admin_* functions already refuse (app.may_manage); on top of
--    that, a trigger on every per-person table refuses any write to the owner's rows made by another signed-in
--    person, so a future function that forgets the check still can't touch the owner. Server jobs and Edge
--    Functions (no signed-in person) are not blocked here; manage-viewer refuses the owner as a target on its own.
-- 2. Admin perks. The owner and co-owners get every cosmetic and benefit for free, derived from their role at check
--    time (not one-time grants): app.is_vip / app.is_beta are true for them, app.owns_item is true for every
--    banner and theme (including ones added to public.cosmetics later), and my_profile lists all of them as owned.
--    Making a co-owner a member again takes the perks away automatically; anything they really own stays.
-- 3. Bulk grant: admin_bulk_give(people[], items[]) gives many items to many people in one go, one admin_log line
--    per person plus one summary line. Same permission rule as giving one item.

-- ---------------------------------------------------------------- 2. perks from role
/** True for the owner and co-owners: they get every cosmetic and benefit without owning it. */
create or replace function app.perks_by_role(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role_of(p_user) in ('owner', 'co_owner'), false);
$$;
revoke all on function app.perks_by_role(uuid) from public, anon;
grant execute on function app.perks_by_role(uuid) to authenticated, service_role;

create or replace function app.is_vip(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.perks_by_role(p_user)
      or coalesce((select s.is_vip from app.account_status s where s.user_id = p_user), false);
$$;
create or replace function app.is_beta(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.perks_by_role(p_user)
      or coalesce((select s.is_beta from app.account_status s where s.user_id = p_user), false);
$$;

/** Does this person have this item: owner and co-owners have every item; everyone else needs an inventory row. */
create or replace function app.owns_item(p_user uuid, p_item text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.cosmetics c where c.id = p_item)
     and (app.perks_by_role(p_user)
          or exists (select 1 from public.cosmetics c where c.id = p_item and c.source = 'free')
          or exists (select 1 from public.inventory i where i.user_id = p_user and i.item_id = p_item and i.revoked_at is null));
$$;
revoke all on function app.owns_item(uuid, text) from public, anon;
grant execute on function app.owns_item(uuid, text) to authenticated, service_role;

/**
 * What a person owns, as my_profile lists it: their inventory rows, plus (owner and co-owners) every other banner and
 * non-free theme with source 'role'.
 */
create or replace function app.owned_items(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.at, x.sort), '[]'::jsonb) from (
    select jsonb_build_object('itemId', i.item_id, 'kind', i.kind, 'source', i.source, 'grantedAt', i.granted_at) as j, i.granted_at as at, c.sort
      from public.inventory i join public.cosmetics c on c.id = i.item_id
     where i.user_id = p_user and i.revoked_at is null
    union all
    select jsonb_build_object('itemId', c.id, 'kind', c.kind, 'source', 'role', 'grantedAt', now()), now(), c.sort
      from public.cosmetics c
     where app.perks_by_role(p_user) and c.source <> 'free'
       and not exists (select 1 from public.inventory i where i.user_id = p_user and i.item_id = c.id and i.revoked_at is null)
  ) x;
$$;
revoke all on function app.owned_items(uuid) from public, anon, authenticated;
grant execute on function app.owned_items(uuid) to service_role;

-- Same as 000040, with the inventory from app.owned_items.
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

-- Wear a banner you own (null takes it off). Owner and co-owners own them all.
create or replace function public.equip_banner(p_banner text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  if p_banner is not null and not (app.owns_item(v_uid, p_banner) and exists (select 1 from public.cosmetics c where c.id = p_banner and c.kind = 'banner')) then
    return 'You don''t own that banner.';
  end if;
  update public.profiles set banner_id = p_banner, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;

-- Use a theme: a free one, one you own, any with VIP (owner and co-owners count as VIP). Null goes back to the default.
create or replace function public.set_my_theme(p_theme text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  if p_theme is not null and not (
       exists (select 1 from public.cosmetics where id = p_theme and kind = 'theme')
       and (app.owns_item(v_uid, p_theme) or app.is_vip(v_uid))) then
    return 'Unlock that theme first.';
  end if;
  update public.profiles set theme_id = p_theme, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;

revoke all on function public.my_profile, public.equip_banner, public.set_my_theme from public, anon;
grant execute on function public.my_profile, public.equip_banner, public.set_my_theme to authenticated, service_role;

/** The signed-in person's own VIP / beta state; byRole = included with being the owner or a co-owner. */
create or replace function public.my_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'isVip', app.is_vip(me.id), 'vipPending', coalesce(s.vip_pending, false), 'isBeta', app.is_beta(me.id),
    'vipPaidAt', s.vip_paid_at, 'vipCancelledAt', s.vip_cancelled_at, 'byRole', app.perks_by_role(me.id))
  from (select auth.uid() as id) me left join app.account_status s on s.user_id = me.id
  where (select app.is_owner()) or (select app.is_viewer());
$$;
revoke all on function public.my_status() from public, anon;
grant execute on function public.my_status() to authenticated;

-- Records: VIP / beta as everything else sees them, plus perksByRole and whether this row is the locked owner.
-- The 000050 function stays as get_records_base (not callable by people) and this one reshapes its rows.
do $do$
begin
  if to_regprocedure('public.get_records_base()') is null then
    alter function public.get_records() rename to get_records_base;
  end if;
end;
$do$;
revoke all on function public.get_records_base() from public, anon, authenticated;

create or replace function public.get_records() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := public.get_records_base(); -- raises for anyone but the owner and co-owners
begin
  return jsonb_set(v, '{people}', coalesce((
    select jsonb_agg(r || jsonb_build_object(
             'isVip', (r->>'isVip')::boolean or app.perks_by_role((r->>'userId')::uuid),
             'isBeta', (r->>'isBeta')::boolean or app.perks_by_role((r->>'userId')::uuid),
             'perksByRole', app.perks_by_role((r->>'userId')::uuid),
             'locked', r->>'role' = 'owner' and (r->>'userId')::uuid is distinct from auth.uid())
           order by ord)
      from jsonb_array_elements(v->'people') with ordinality as t(r, ord)), '[]'::jsonb));
end;
$$;
revoke all on function public.get_records() from public, anon;
grant execute on function public.get_records() to authenticated;

-- Inventory as admins see it: also says whether the person has everything through their role.
create or replace function public.admin_inventory(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can see inventories.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'itemId', i.item_id, 'kind', i.kind, 'source', i.source, 'name', c.name, 'rarity', c.rarity,
        'grantedAt', i.granted_at, 'grantedBy', (select u.email from auth.users u where u.id = i.granted_by),
        'revokedAt', i.revoked_at, 'revokedBy', (select u.email from auth.users u where u.id = i.revoked_by))
        order by i.revoked_at is not null, i.granted_at desc)
      from public.inventory i join public.cosmetics c on c.id = i.item_id where i.user_id = p_user), '[]'::jsonb),
    'bannerId', (select p.banner_id from public.profiles p where p.user_id = p_user),
    'themeId', (select p.theme_id from public.profiles p where p.user_id = p_user),
    'canManage', app.may_manage(auth.uid(), p_user),
    'perksByRole', app.perks_by_role(p_user),
    'catalogSize', (select count(*) from public.cosmetics c where c.source <> 'free'));
end;
$$;
revoke all on function public.admin_inventory(uuid) from public, anon;
grant execute on function public.admin_inventory(uuid) to authenticated;

-- ---------------------------------------------------------------- 1. owner lock (defense in depth)
/**
 * Refuses a write to a row about the owner when a signed-in person other than the owner makes it. auth.uid() is
 * null for server jobs, Edge Functions and migrations, which are allowed (they check on their own).
 */
create or replace function app.guard_owner_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else null end;
  v_owner uuid := (select user_id from app.owner limit 1);
  v_me uuid := auth.uid();
begin
  if v_me is not null and v_me is distinct from v_owner and v_owner is not null
     and ((v_row->>'user_id')::uuid = v_owner or (v_old->>'user_id')::uuid = v_owner) then
    raise exception 'Only the owner can change the owner''s account.' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
revoke all on function app.guard_owner_row() from public, anon, authenticated;

do $do$
declare t text;
begin
  foreach t in array array['app.account_status', 'public.profiles', 'public.inventory', 'public.username_history',
                           'public.banner_drops', 'app.update_rollout_people'] loop
    if to_regclass(t) is not null then
      execute format('drop trigger if exists guard_owner_row on %s', t);
      execute format('create trigger guard_owner_row before insert or update or delete on %s for each row execute function app.guard_owner_row()', t);
    end if;
  end loop;
end;
$do$;

-- ---------------------------------------------------------------- 3. bulk grant
/**
 * Gives every item in p_items to every person in p_users (owner and co-owners only; up to 500 people and every item
 * at once). The owner (locked for everyone else), the owner and co-owners (they already have everything through their
 * role) and waiting logins are skipped and listed. Items someone already has are left alone; taken-away items
 * come back. Logs one 'inventory_add_bulk' line per person who got something, plus one 'bulk_give' summary line.
 */
create or replace function public.admin_bulk_give(p_users uuid[], p_items text[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
  v_users uuid[];
  v_items text[];
  v_unknown text;
  u uuid;
  it text;
  v_new text[];
  v_role text;
  v_people int := 0;
  v_given int := 0;
  v_had int := 0;
  v_skipped jsonb := '[]'::jsonb;
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can give items.' using errcode = '42501';
  end if;
  select array_agg(distinct x) into v_users from unnest(p_users) x where x is not null;
  select array_agg(distinct x order by x) into v_items from unnest(p_items) x where x is not null;
  if v_users is null or v_items is null then
    raise exception 'Pick at least one person and one item.' using errcode = '22023';
  end if;
  if cardinality(v_users) > 500 then
    raise exception 'Pick up to 500 people at a time.' using errcode = '22023';
  end if;
  select x into v_unknown from unnest(v_items) x where not exists (select 1 from public.cosmetics c where c.id = x and c.source <> 'free') limit 1;
  if v_unknown is not null then
    raise exception 'There is no item called %.', v_unknown using errcode = '22023';
  end if;

  foreach u in array v_users loop
    v_role := app.role_of(u);
    -- The owner is locked for everyone else; admins already have everything; waiting logins have no inventory.
    if v_role = 'owner' and u is distinct from v_me then
      v_skipped := v_skipped || jsonb_build_object('userId', u, 'reason', 'owner');
      continue;
    end if;
    if app.perks_by_role(u) then
      v_skipped := v_skipped || jsonb_build_object('userId', u, 'reason', 'has_everything');
      continue;
    end if;
    if v_role is distinct from 'member' or not app.may_manage(v_me, u) then
      v_skipped := v_skipped || jsonb_build_object('userId', u, 'reason', 'not_allowed');
      continue;
    end if;
    v_new := '{}';
    foreach it in array v_items loop
      if exists (select 1 from public.inventory i where i.user_id = u and i.item_id = it and i.revoked_at is null) then
        v_had := v_had + 1;
      else
        perform app.grant_item(u, it, 'admin', v_me);
        v_new := v_new || it;
      end if;
    end loop;
    if cardinality(v_new) > 0 then
      v_people := v_people + 1;
      v_given := v_given + cardinality(v_new);
      perform app.log_admin(v_me, u, 'inventory_add_bulk', jsonb_build_object(
        'count', cardinality(v_new),
        'items', (select jsonb_agg(c.name order by c.sort) from (select * from public.cosmetics c where c.id = any(v_new) order by c.sort limit 12) c),
        'more', greatest(0, cardinality(v_new) - 12)));
    end if;
  end loop;

  perform app.log_admin(v_me, null, 'bulk_give', jsonb_build_object(
    'people', v_people, 'given', v_given, 'picked', cardinality(v_users), 'itemCount', cardinality(v_items),
    'items', (select jsonb_agg(c.name order by c.sort) from (select * from public.cosmetics c where c.id = any(v_items) order by c.sort limit 12) c),
    'more', greatest(0, cardinality(v_items) - 12), 'skipped', jsonb_array_length(v_skipped)));
  return jsonb_build_object('people', v_people, 'given', v_given, 'alreadyHad', v_had, 'skipped', v_skipped);
end;
$$;
revoke all on function public.admin_bulk_give(uuid[], text[]) from public, anon;
grant execute on function public.admin_bulk_give(uuid[], text[]) to authenticated;
