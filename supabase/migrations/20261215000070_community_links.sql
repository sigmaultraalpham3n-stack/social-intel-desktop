-- Community links: the Discord invite (2026-12-15).
--
-- Jackson asked for a small "Join our Discord" card in the app and a note pointing people with a Problem to Discord
-- for a faster answer. The server may not exist yet, so the invite is a setting the owner pastes in Settings: until
-- it is set, both pieces stay hidden, and setting it later needs no app update.

create table app.community_config (
  singleton boolean primary key default true check (singleton),
  -- A Discord invite, e.g. https://discord.gg/AbC123. Null = nothing Discord-related is shown in the app.
  discord_invite text check (discord_invite is null or (discord_invite ~ '^https://(discord\.gg|(www\.)?discord\.com/invite)/[A-Za-z0-9-]{2,40}$')),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into app.community_config (singleton) values (true);
alter table app.community_config enable row level security;
alter table app.community_config force row level security;
revoke all on app.community_config from public, anon, authenticated;

/** What the Discord card and the Feedback note need. Everyone signed in to the app can read it. */
create or replace function public.community_links() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('discordInvite', c.discord_invite)
    from app.community_config c
   where (select app.is_owner()) or (select app.is_viewer());
$$;

/** Owner only: set or clear the Discord invite (empty clears it and hides the card). */
create or replace function public.admin_set_discord_invite(p_link text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (select app.is_owner()) then
    raise exception 'Only the owner can change the Discord link.' using errcode = '42501';
  end if;
  update app.community_config
     set discord_invite = nullif(trim(p_link), ''), updated_at = now(), updated_by = auth.uid();
  perform app.log_admin(auth.uid(), null, 'set_discord_invite', jsonb_build_object('link', nullif(trim(p_link), '')));
  return public.community_links();
exception when check_violation then
  raise exception 'Paste a Discord invite link, like https://discord.gg/AbC123.' using errcode = '22023';
end;
$$;

revoke all on function public.community_links(), public.admin_set_discord_invite(text) from public, anon;
grant execute on function public.community_links(), public.admin_set_discord_invite(text) to authenticated;
