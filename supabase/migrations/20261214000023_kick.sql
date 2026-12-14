-- Kick (Jackson, 2026-12-14): tracked Kick channels through Kick's official public API (free, app token).
-- Kick's public API has no VOD or clip endpoints yet, so Kick channels get live status and stream snapshots only.

alter table public.platforms drop constraint platforms_id_check;
alter table public.platforms add constraint platforms_id_check
  check (id in ('youtube','twitch','x','threads','instagram','facebook','pinterest','tiktok','reddit','kick'));
insert into public.platforms (id, display_name, enabled) values ('kick', 'Kick', true) on conflict (id) do nothing;
insert into public.platform_capabilities (platform_id, capability, status, note) values
  ('kick', 'discover', 'unavailable', 'Tracked channels only: the app follows Kick channels you add, not Kick-wide trends'),
  ('kick', 'tracked', 'available', 'Official public API: channel, live status and viewers. No VODs, clips or follower counts')
on conflict (platform_id, capability) do nothing;

alter table public.tracked_accounts drop constraint tracked_accounts_platform_id_check;
alter table public.tracked_accounts add constraint tracked_accounts_platform_id_check
  check (platform_id in ('youtube', 'twitch', 'kick'));

-- Live status as the collector last saw it (null until the first check after this migration).
alter table public.tracked_accounts add column is_live boolean;

create or replace view public.v_tracked_accounts with (security_invoker = true) as
select t.id, t.platform_id, t.input, t.status, t.error, t.added_at, t.last_checked_at, t.creator_id, t.external_id,
       coalesce(t.display_name, c.display_name) as display_name,
       coalesce(t.handle, c.handle) as handle,
       coalesce(t.profile_url, c.profile_url) as profile_url,
       coalesce(t.avatar_url, c.avatar_url) as avatar_url,
       o.followers, o.total_views, o.video_count, o.observed_at as stats_observed_at,
       (select count(*) from public.content_items i where i.creator_id = t.creator_id) as items,
       (select count(*) from public.highlights h join public.content_items i on i.id = h.item_id
         where i.creator_id = t.creator_id) as highlights,
       coalesce(t.is_live and t.last_checked_at > now() - interval '4 hours',
         exists (select 1 from public.content_items i where i.creator_id = t.creator_id and i.content_type = 'livestream'
                   and i.last_seen_at > now() - interval '4 hours'
                   and i.last_seen_at = (select max(i2.last_seen_at) from public.content_items i2 where i2.creator_id = t.creator_id))) as live_now
  from public.tracked_accounts t
  left join public.creators c on c.id = t.creator_id
  left join lateral (select followers, total_views, video_count, observed_at from public.creator_observations
                      where creator_id = t.creator_id order by observed_at desc limit 1) o on true;
