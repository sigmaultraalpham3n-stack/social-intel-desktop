-- Performance tab: per-video analytics from YouTube's official Analytics API (Google sign-in, read-only).
-- Each person sees only their own rows (same rule as the other Performance tables, migration 000026).
-- Returning/new viewers are NOT stored: no official API (YouTube or TikTok) provides them.
set client_min_messages = warning;

-- Latest lifetime analytics per video (one row per person and video, replaced at each sync).
create table public.own_video_analytics (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  account_id uuid not null references public.connected_accounts (id) on delete cascade,
  item_id uuid not null references public.content_items (id) on delete cascade,
  observed_at timestamptz not null default now(),
  views bigint,
  watch_minutes double precision,
  avg_view_duration_s double precision,
  avg_view_pct double precision,
  likes bigint,
  dislikes bigint,
  comments bigint,
  shares bigint,
  subscribers_gained bigint,
  subscribers_lost bigint,
  -- Audience-retention curve: [{ "at": 0..1 of the video, "ratio": share of viewers still watching, "relative": vs similar videos }].
  retention jsonb,
  retention_at timestamptz,
  primary key (owner_id, item_id)
);
create index own_video_analytics_account on public.own_video_analytics (account_id);
alter table public.own_video_analytics enable row level security;
alter table public.own_video_analytics force row level security;
create policy personal_read on public.own_video_analytics for select to authenticated
  using (owner_id = (select auth.uid()) and ((select app.is_owner()) or (select app.is_viewer())));
revoke all on public.own_video_analytics from public, anon, authenticated;
grant select on public.own_video_analytics to authenticated;
grant select, insert, update, delete on public.own_video_analytics to service_role;

-- Removing a linked account also deletes its sign-in tokens from Vault (TikTok and Google alike).
create or replace function app.drop_account_tokens() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.vault_secret_name is not null
     and not exists (select 1 from public.connected_accounts where vault_secret_name = old.vault_secret_name and id <> old.id) then
    delete from vault.secrets where name = old.vault_secret_name;
  end if;
  return old;
end;
$$;
revoke all on function app.drop_account_tokens from public, anon, authenticated;
drop trigger if exists drop_account_tokens on public.connected_accounts;
create trigger drop_account_tokens after delete on public.connected_accounts
  for each row execute function app.drop_account_tokens();

-- Read views: new columns are appended (existing ones keep their order and types).
create or replace view public.v_own_accounts with (security_invoker = true) as
select a.id as account_id, a.platform_id, a.handle, a.external_id, a.status, a.connected_at, a.last_sync_at,
       o.followers, o.views, o.likes, o.extra, o.observed_at,
       ('yt-analytics.readonly' = any (a.scopes)) as analytics_linked
  from public.connected_accounts a
  left join lateral (select followers, views, likes, extra, observed_at from public.own_account_observations
                      where account_id = a.id order by observed_at desc limit 1) o on true;

create or replace view public.v_own_content with (security_invoker = true) as
select o.account_id, i.id as item_id, i.platform_id, i.content_type, i.title, i.url, i.thumbnail_url, i.published_at,
       o.views, o.likes, o.comments, coalesce(o.shares, va.shares) as shares, o.observed_at,
       i.duration_s, va.watch_minutes, va.avg_view_duration_s, va.avg_view_pct, va.dislikes,
       va.subscribers_gained, va.subscribers_lost, va.observed_at as analytics_at, (va.retention is not null) as has_retention
  from public.content_items i
  join lateral (select account_id, views, likes, comments, shares, observed_at from public.own_content_observations
                 where item_id = i.id order by observed_at desc limit 1) o on true
  left join lateral (select * from public.own_video_analytics where item_id = i.id limit 1) va on true;

grant select on public.v_own_accounts, public.v_own_content to authenticated;
revoke all on public.v_own_accounts, public.v_own_content from anon;

-- Per-video history for the expanded row (views/likes over time). Same per-person rule as the table.
create or replace view public.v_own_video_history with (security_invoker = true) as
select item_id, observed_at, views, likes, comments, shares from public.own_content_observations;
grant select on public.v_own_video_history to authenticated;
revoke all on public.v_own_video_history from anon;
