-- Sign-in screen community links (2026-12-16): Discord plus TikTok, YouTube and Instagram pages the owner sets in
-- Settings. Shown on the sign-in screen, so anyone (anon) can read them; empty ones stay hidden. Same link shapes as
-- packages/shared/src/social.ts.

alter table app.community_config
  add column if not exists tiktok_url text check (tiktok_url is null or tiktok_url ~ '^https://(www\.)?tiktok\.com/@[A-Za-z0-9._]{2,24}$'),
  add column if not exists youtube_url text check (youtube_url is null or youtube_url ~ '^https://(www\.)?youtube\.com/(@[A-Za-z0-9._-]{3,30}|channel/UC[A-Za-z0-9_-]{22})$'),
  add column if not exists instagram_url text check (instagram_url is null or instagram_url ~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._]{1,30}$');

/** Public links for the sign-in screen and the app. Nothing secret: these are public invite / profile links. */
create or replace function public.public_links() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('discordInvite', c.discord_invite, 'tiktok', c.tiktok_url, 'youtube', c.youtube_url, 'instagram', c.instagram_url)
    from app.community_config c;
$$;
revoke all on function public.public_links() from public;
grant execute on function public.public_links() to anon, authenticated;

create or replace function public.community_links() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.public_links() where (select app.is_owner()) or (select app.is_viewer());
$$;

/** Owner only: set or clear one platform's link ('' clears it). Discord goes through admin_set_discord_invite. */
create or replace function public.admin_set_social_link(p_platform text, p_link text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
begin
  if not (select app.is_owner()) then
    raise exception 'Only the owner can change the social links.' using errcode = '42501';
  end if;
  if p_platform = 'discord' then
    return public.admin_set_discord_invite(coalesce(v_link, ''));
  elsif p_platform = 'tiktok' then
    update app.community_config set tiktok_url = v_link, updated_at = now(), updated_by = auth.uid();
  elsif p_platform = 'youtube' then
    update app.community_config set youtube_url = v_link, updated_at = now(), updated_by = auth.uid();
  elsif p_platform = 'instagram' then
    update app.community_config set instagram_url = v_link, updated_at = now(), updated_by = auth.uid();
  else
    raise exception 'Pick Discord, TikTok, YouTube or Instagram.' using errcode = '22023';
  end if;
  perform app.log_admin(auth.uid(), null, 'set_social_link', jsonb_build_object('platform', p_platform, 'link', v_link));
  return public.public_links();
exception when check_violation then
  raise exception 'Paste the full link to that page, like https://www.%.com/@yourname.', p_platform using errcode = '22023';
end;
$$;
revoke all on function public.admin_set_social_link(text, text) from public, anon;
grant execute on function public.admin_set_social_link(text, text) to authenticated;
