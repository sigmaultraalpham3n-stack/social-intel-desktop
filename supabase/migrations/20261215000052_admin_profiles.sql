-- Admin tools for profiles (2026-12-15). Needs 000040 (profiles, inventory), 000050 (records, log) and 000051 (messages).
--
-- 1. admin_rename: the owner or a co-owner changes someone's username (same rules: 3-12 characters, letters, numbers,
--    . - _, no profanity, unique; the 14-day limit doesn't apply) and must tell them why. The note goes to the
--    person's Overview (message kind 'rename'), into username_history, and into the admin log.
-- 2. Inventory: see everything a person owns (including items taken away) and give or take away banners and themes,
--    for recovery and moderation. Logged.
-- 3. VIP and beta switches now also give or take away the VIP / Beta special banners.
-- Same rule as everywhere: the owner can act on anyone, co-owners on members (app.require_manage).

-- ---------------------------------------------------------------- 1. username change by an admin
create or replace function public.admin_rename(p_user uuid, p_name text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_new text := btrim(coalesce(p_name, ''));
  v_msg text := nullif(btrim(coalesce(p_message, '')), '');
  v_problem text;
begin
  perform app.require_manage(p_user);
  if v_msg is null then
    raise exception 'Write them a short message saying why.' using errcode = '22023';
  end if;
  if char_length(v_msg) > 500 then
    raise exception 'Keep the message under 500 characters.' using errcode = '22023';
  end if;
  select username into v_old from public.profiles where user_id = p_user;
  v_problem := app.set_username(p_user, v_new, auth.uid(), v_msg);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform app.log_admin(auth.uid(), p_user, 'rename', jsonb_strip_nulls(jsonb_build_object('from', v_old, 'to', v_new, 'reason', v_msg)));
  perform app.send_message(auth.uid(), p_user, 'Your username was changed',
    format('Your username is now %s%s. %s', v_new, case when v_old is not null then format(' (it was %s)', v_old) else '' end, v_msg), 'rename');
  return v_new;
end;
$$;

-- ---------------------------------------------------------------- 2. inventory
/** Everything a person owns or used to own, newest first, plus what they have equipped. */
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
    'canManage', app.may_manage(auth.uid(), p_user));
end;
$$;

create or replace function public.admin_give_item(p_user uuid, p_item text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_manage(p_user);
  if not app.grant_item(p_user, p_item, 'admin', auth.uid()) then
    raise exception 'There is no item called %.', p_item using errcode = '22023';
  end if;
  perform app.log_admin(auth.uid(), p_user, 'inventory_add',
    jsonb_build_object('item', (select c.name from public.cosmetics c where c.id = p_item), 'itemId', p_item));
  return true;
end;
$$;

create or replace function public.admin_take_item(p_user uuid, p_item text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_manage(p_user);
  if not app.revoke_item(p_user, p_item, auth.uid()) then
    return false; -- they didn't have it (or it was already taken away)
  end if;
  perform app.log_admin(auth.uid(), p_user, 'inventory_remove',
    jsonb_build_object('item', (select c.name from public.cosmetics c where c.id = p_item), 'itemId', p_item));
  return true;
end;
$$;

revoke all on function public.admin_rename(uuid, text, text), public.admin_inventory(uuid), public.admin_give_item(uuid, text), public.admin_take_item(uuid, text)
  from public, anon;
grant execute on function public.admin_rename(uuid, text, text), public.admin_inventory(uuid), public.admin_give_item(uuid, text), public.admin_take_item(uuid, text)
  to authenticated;

-- ---------------------------------------------------------------- 3. VIP / beta switches also move the special banners
-- Same as 000050, plus: VIP on gives banner.vip (bringing it back if it was taken away), VIP off takes it away;
-- the same for beta and banner.beta.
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
    if p_vip then perform app.grant_item(p_user, 'banner.vip', 'special', p_actor);
    else perform app.revoke_item(p_user, 'banner.vip', p_actor); end if;
  elsif p_vip and v_old.vip_pending then
    update app.account_status set vip_pending = false, updated_at = now() where user_id = p_user;
    perform app.log_admin(p_actor, p_user, 'grant_vip', jsonb_build_object('paidAt', v_old.vip_paid_at, 'alreadyVip', true));
  end if;
  if p_beta is not null and p_beta is distinct from v_old.is_beta then
    update app.account_status set is_beta = p_beta, updated_at = now() where user_id = p_user;
    perform app.log_admin(p_actor, p_user, case when p_beta then 'set_beta' else 'remove_beta' end);
    if p_beta then perform app.grant_item(p_user, 'banner.beta', 'special', p_actor);
    else perform app.revoke_item(p_user, 'banner.beta', p_actor); end if;
  end if;
end;
$$;
revoke all on function app.set_flags(uuid, uuid, boolean, boolean) from public, anon, authenticated;
