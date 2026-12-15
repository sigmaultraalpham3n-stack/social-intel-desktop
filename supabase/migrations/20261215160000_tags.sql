-- Profile tags (2026-12-15, thread "Build profile, handle and achievement upgrades").
--
-- Jackson: achievements can give "tags", similar to Discord's: little words next to the display name on the profile.
-- VIP and Beta (and Owner / Co-owner) tags come with the account and are drawn by the app from my_profile's flags.
-- The earned tags are catalog items (kind 'tag', source 'reward') claimed through claim_rewards exactly like reward
-- banners; the person picks up to 3 to show (profiles.tags). Owner and co-owners own every tag through their role.
-- The same ids are in packages/shared/src/cosmetics.ts (TAGS); a test keeps them in step.

alter table public.cosmetics drop constraint if exists cosmetics_id_check;
alter table public.cosmetics add constraint cosmetics_id_check check (id ~ '^(banner|theme|tag|border)\.[a-z0-9-]+$');
alter table public.cosmetics drop constraint if exists cosmetics_kind_check;
alter table public.cosmetics add constraint cosmetics_kind_check check (kind in ('banner', 'theme', 'tag', 'border'));
alter table public.inventory drop constraint if exists inventory_kind_check;
alter table public.inventory add constraint inventory_kind_check check (kind in ('banner', 'theme', 'tag', 'border'));

insert into public.cosmetics (id, kind, name, rarity, source, sort) values
  ('tag.newbie', 'tag', 'Newbie', 'common', 'reward', 300),
  ('tag.early-bird', 'tag', 'Early Bird', 'common', 'reward', 301),
  ('tag.weekender', 'tag', 'Weekender', 'common', 'reward', 302),
  ('tag.collector', 'tag', 'Collector', 'common', 'reward', 303),
  ('tag.voice', 'tag', 'Voice', 'common', 'reward', 304),
  ('tag.creator', 'tag', 'Creator', 'common', 'reward', 305),
  ('tag.on-fire', 'tag', 'On Fire', 'rare', 'reward', 306),
  ('tag.explorer', 'tag', 'Explorer', 'rare', 'reward', 307),
  ('tag.trendsetter', 'tag', 'Trendsetter', 'rare', 'reward', 308),
  ('tag.scout', 'tag', 'Scout', 'rare', 'reward', 309),
  ('tag.power-user', 'tag', 'Power User', 'epic', 'reward', 310),
  ('tag.oracle', 'tag', 'Oracle', 'epic', 'reward', 311),
  ('tag.unstoppable', 'tag', 'Unstoppable', 'epic', 'reward', 312),
  ('tag.legend', 'tag', 'Legend', 'legendary', 'reward', 313),
  ('tag.completionist', 'tag', 'Completionist', 'legendary', 'reward', 314)

on conflict (id) do update set kind = excluded.kind, name = excluded.name, rarity = excluded.rarity, source = excluded.source, sort = excluded.sort;

alter table public.profiles add column if not exists tags text[] not null default '{}' check (cardinality(tags) <= 3);

-- The tags to show next to the name, in order (up to 3, each one the person owns). Returns why it was refused, or null.
create or replace function public.set_my_tags(p_tags text[]) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_tags text[] := coalesce(p_tags, '{}');
  t text;
begin
  if v_uid is null or not (select app.is_person()) then return 'Sign in first.'; end if;
  if cardinality(v_tags) > 3 then return 'Pick up to 3 tags.'; end if;
  if cardinality(v_tags) <> (select count(distinct x) from unnest(v_tags) x) then return 'Each tag can only be shown once.'; end if;
  foreach t in array v_tags loop
    if not exists (select 1 from public.cosmetics c where c.id = t and c.kind = 'tag') or not app.owns_item(v_uid, t) then
      return 'You haven''t earned that tag yet.';
    end if;
  end loop;
  perform app.ensure_profile(v_uid);
  update public.profiles set tags = v_tags, updated_at = now() where user_id = v_uid;
  return null;
end;
$$;
revoke all on function public.set_my_tags from public, anon;
grant execute on function public.set_my_tags to authenticated, service_role;

-- my_profile with the shown tags (any the person no longer owns are left out).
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
