-- Fix (2026-12-16): Supabase refuses an UPDATE with no WHERE clause ("UPDATE requires a WHERE clause", the
-- safeupdate guard on API requests), so saving the Discord / social links and the VIP payment links failed.
-- Their config tables hold one row (singleton = true): target it explicitly. Same functions otherwise.

create or replace function public.admin_set_discord_invite(p_link text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (select app.is_owner()) then
    raise exception 'Only the owner can change the Discord link.' using errcode = '42501';
  end if;
  update app.community_config
     set discord_invite = nullif(trim(p_link), ''), updated_at = now(), updated_by = auth.uid()
   where singleton;
  perform app.log_admin(auth.uid(), null, 'set_discord_invite', jsonb_build_object('link', nullif(trim(p_link), '')));
  return public.community_links();
exception when check_violation then
  raise exception 'Paste a Discord invite link, like https://discord.gg/AbC123.' using errcode = '22023';
end;
$$;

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
    update app.community_config set tiktok_url = v_link, updated_at = now(), updated_by = auth.uid() where singleton;
  elsif p_platform = 'youtube' then
    update app.community_config set youtube_url = v_link, updated_at = now(), updated_by = auth.uid() where singleton;
  elsif p_platform = 'instagram' then
    update app.community_config set instagram_url = v_link, updated_at = now(), updated_by = auth.uid() where singleton;
  else
    raise exception 'Pick Discord, TikTok, YouTube or Instagram.' using errcode = '22023';
  end if;
  perform app.log_admin(auth.uid(), null, 'set_social_link', jsonb_build_object('platform', p_platform, 'link', v_link));
  return public.public_links();
exception when check_violation then
  raise exception 'Paste the full link to that page, like https://www.%.com/@yourname.', p_platform using errcode = '22023';
end;
$$;

create or replace function public.admin_set_vip_links(p_payment text, p_manage text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (select app.is_owner()) then
    raise exception 'Only the owner can change the payment link.' using errcode = '42501';
  end if;
  update app.vip_config
     set payment_link = nullif(trim(p_payment), ''), manage_link = nullif(trim(p_manage), ''), updated_at = now(), updated_by = auth.uid()
   where singleton;
  return public.vip_offer();
exception when check_violation then
  raise exception 'Paste the full https:// link from your payment provider.' using errcode = '22023';
end;
$$;
