-- VIP photo banners (2026-12-15, thread "Build profile, handle and achievement upgrades").
--
-- Jackson: VIP can pick a photo and use it as their profile banner, cropped and positioned like TikTok's. The app
-- crops it to 1440 x 400 and saves a WebP/JPEG data URL (at most 400,000 characters). Only VIP (and the owner and
-- co-owners, who have VIP through their role) can upload or wear one; if VIP ends the photo is kept but not shown.
-- Wearing a normal banner takes the photo banner off (equip_banner), and wearing the photo takes the normal one off.

alter table public.profiles
  add column if not exists custom_banner text check (custom_banner is null or (char_length(custom_banner) <= 400000
    and custom_banner ~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$')),
  add column if not exists custom_banner_on boolean not null default false;

-- p_mode: 'upload' (p_data = the cropped picture; also wears it), 'wear', 'off', 'remove'. Returns why it was refused, or null.
create or replace function public.set_my_custom_banner(p_mode text, p_data text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  if p_mode in ('upload', 'wear') and not app.is_vip(v_uid) then return 'Photo banners are a VIP perk.'; end if;
  if p_mode = 'upload' then
    if p_data is null or char_length(p_data) > 400000 or p_data !~ '^data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$' then
      return 'That picture can''t be used. Try another one.';
    end if;
    update public.profiles set custom_banner = p_data, custom_banner_on = true, banner_id = null, updated_at = now() where user_id = v_uid;
  elsif p_mode = 'wear' then
    if not exists (select 1 from public.profiles where user_id = v_uid and custom_banner is not null) then return 'Pick a photo first.'; end if;
    update public.profiles set custom_banner_on = true, banner_id = null, updated_at = now() where user_id = v_uid;
  elsif p_mode = 'off' then
    update public.profiles set custom_banner_on = false, updated_at = now() where user_id = v_uid;
  elsif p_mode = 'remove' then
    update public.profiles set custom_banner = null, custom_banner_on = false, updated_at = now() where user_id = v_uid;
  else
    return 'Unknown banner change.';
  end if;
  return null;
end;
$$;
revoke all on function public.set_my_custom_banner from public, anon;
grant execute on function public.set_my_custom_banner to authenticated, service_role;

-- Same as 000080, and wearing a normal banner takes the photo banner off.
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
  update public.profiles set banner_id = p_banner, custom_banner_on = false, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;


-- my_profile with the photo banner.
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
    'tags', to_jsonb(coalesce((select array_agg(t order by o) from unnest(p.tags) with ordinality u(t, o) where app.owns_item(v_uid, t)), '{}'::text[])),
    'bannerId', p.banner_id,
    -- VIP photo banner: kept while VIP lapses, shown again when VIP comes back.
    'customBanner', case when v_vip then p.custom_banner end,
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

revoke all on function public.my_profile, public.equip_banner from public, anon;
grant execute on function public.my_profile, public.equip_banner to authenticated, service_role;
