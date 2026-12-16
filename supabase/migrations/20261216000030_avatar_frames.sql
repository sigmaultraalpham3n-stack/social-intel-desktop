-- Animated profile picture frames (2026-12-16). Same idea as banner borders, different styles, around the round
-- picture. 18 are achievement rewards (claimed with claim_rewards like reward borders); 2 are VIP-only and 2 are
-- Beta-only, held while the person has that status. The owner and co-owners have them all through their role.
-- Catalog mirrors FRAMES in packages/shared/src/cosmetics.ts (a test checks every id is seeded).

alter table public.cosmetics drop constraint if exists cosmetics_id_check;
alter table public.cosmetics add constraint cosmetics_id_check check (id ~ '^(banner|theme|tag|border|frame)\.[a-z0-9-]+$');
alter table public.cosmetics drop constraint if exists cosmetics_kind_check;
alter table public.cosmetics add constraint cosmetics_kind_check check (kind in ('banner', 'theme', 'tag', 'border', 'frame'));
alter table public.inventory drop constraint if exists inventory_kind_check;
alter table public.inventory add constraint inventory_kind_check check (kind in ('banner', 'theme', 'tag', 'border', 'frame'));

insert into public.cosmetics (id, kind, name, rarity, source, sort) values
  ('frame.first-light', 'frame', 'First Light', 'common', 'reward', 500),
  ('frame.weekend-glow', 'frame', 'Weekend Glow', 'common', 'reward', 501),
  ('frame.bookmark', 'frame', 'Bookmark Ring', 'common', 'reward', 502),
  ('frame.echo', 'frame', 'Echo', 'common', 'reward', 503),
  ('frame.linked', 'frame', 'Linked', 'common', 'reward', 504),
  ('frame.play-ring', 'frame', 'Play Ring', 'common', 'reward', 505),
  ('frame.duet', 'frame', 'Duet', 'common', 'reward', 506),
  ('frame.ember', 'frame', 'Ember', 'rare', 'reward', 507),
  ('frame.compass', 'frame', 'Compass', 'rare', 'reward', 508),
  ('frame.starlight', 'frame', 'Starlight', 'rare', 'reward', 509),
  ('frame.radar', 'frame', 'Radar', 'rare', 'reward', 510),
  ('frame.nebula', 'frame', 'Nebula', 'epic', 'reward', 511),
  ('frame.blaze', 'frame', 'Blaze', 'epic', 'reward', 512),
  ('frame.overclock', 'frame', 'Overclock', 'epic', 'reward', 513),
  ('frame.red-carpet', 'frame', 'Red Carpet', 'epic', 'reward', 514),
  ('frame.spotlight', 'frame', 'Spotlight Halo', 'epic', 'reward', 515),
  ('frame.supernova', 'frame', 'Supernova', 'legendary', 'reward', 516),
  ('frame.everything', 'frame', 'Everything', 'legendary', 'reward', 517),
  ('frame.vip-crown', 'frame', 'VIP Crown', 'special', 'special', 518),
  ('frame.vip-gold', 'frame', 'Gold Halo', 'special', 'special', 519),
  ('frame.beta-circuit', 'frame', 'Beta Circuit', 'special', 'special', 520),
  ('frame.beta-glitch', 'frame', 'Beta Glitch', 'special', 'special', 521)
on conflict (id) do update set kind = excluded.kind, name = excluded.name, rarity = excluded.rarity, source = excluded.source, sort = excluded.sort;

alter table public.profiles add column if not exists frame_id text references public.cosmetics (id);

/** VIP / Beta frames follow the status: given while they have it, taken back when it ends (admins keep everything). */
create or replace function app.sync_exclusive_frames(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_vip boolean := app.is_vip(p_user);
  v_beta boolean := app.is_beta(p_user);
begin
  if app.perks_by_role(p_user) then return; end if;
  if v_vip then
    perform app.grant_once(p_user, 'frame.vip-crown', 'special'); perform app.grant_once(p_user, 'frame.vip-gold', 'special');
  else
    update public.inventory set revoked_at = now() where user_id = p_user and item_id like 'frame.vip-%' and revoked_at is null;
  end if;
  if v_beta then
    perform app.grant_once(p_user, 'frame.beta-circuit', 'special'); perform app.grant_once(p_user, 'frame.beta-glitch', 'special');
  else
    update public.inventory set revoked_at = now() where user_id = p_user and item_id like 'frame.beta-%' and revoked_at is null;
  end if;
end;
$$;
revoke all on function app.sync_exclusive_frames(uuid) from public, anon, authenticated;

create or replace function public.equip_frame(p_frame text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  perform app.ensure_profile(v_uid);
  perform app.sync_exclusive_frames(v_uid);
  if p_frame is not null and not (app.owns_item(v_uid, p_frame) and exists (select 1 from public.cosmetics c where c.id = p_frame and c.kind = 'frame')) then
    return 'You don''t own that frame.';
  end if;
  update public.profiles set frame_id = p_frame, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;
revoke all on function public.equip_frame(text) from public, anon;
grant execute on function public.equip_frame(text) to authenticated, service_role;

-- my_profile: as in 000180, plus the worn frame and the VIP / Beta frames kept in step with the status.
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
  perform app.sync_exclusive_frames(v_uid);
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
    'frameId', case when p.frame_id is not null and app.owns_item(v_uid, p.frame_id) then p.frame_id end,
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

