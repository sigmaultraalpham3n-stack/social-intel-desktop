-- Own accounts (Performance tab): YouTube channel public stats by handle, TikTok via read-only OAuth (Display API).
-- OAuth tokens live only in Vault; connected_accounts stores the Vault secret name.

-- Vault helpers for Edge Functions (service_role only).
create or replace function app.vault_put(p_name text, p_value text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from vault.secrets where name = p_name) then
    perform vault.update_secret((select id from vault.secrets where name = p_name), p_value);
  else
    perform vault.create_secret(p_value, p_name);
  end if;
end;
$$;
create or replace function app.vault_get(p_name text) returns text
language sql stable security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = p_name limit 1;
$$;
create or replace function public.svc_vault_put(p_name text, p_value text) returns void
language sql security definer set search_path = '' as $$ select app.vault_put(p_name, p_value); $$;
create or replace function public.svc_vault_get(p_name text) returns text
language sql security definer set search_path = '' as $$ select app.vault_get(p_name); $$;
revoke all on function app.vault_put, app.vault_get, public.svc_vault_put, public.svc_vault_get from public, anon, authenticated;
grant execute on function public.svc_vault_put, public.svc_vault_get to service_role;

-- One-time OAuth state values (CSRF protection), valid 15 minutes.
create table public.oauth_states (
  state text primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  platform_id text not null references public.platforms (id),
  created_at timestamptz not null default now()
);
alter table public.oauth_states enable row level security;
alter table public.oauth_states force row level security;
revoke all on public.oauth_states from anon, authenticated;
grant select, insert, delete on public.oauth_states to service_role;

-- Own-content observations are linked to items; YouTube public-stat history obeys the same 30-day rule.
create or replace function app.own_retention() returns void
language sql security definer set search_path = '' as $$
  delete from public.own_account_observations o using public.connected_accounts a
   where a.id = o.account_id and a.platform_id = 'youtube' and not ('youtube.readonly' = any (a.scopes))
     and o.observed_at < now() - interval '30 days';
  delete from public.own_content_observations o using public.connected_accounts a
   where a.id = o.account_id and a.platform_id = 'youtube' and not ('youtube.readonly' = any (a.scopes))
     and o.observed_at < now() - interval '30 days';
  delete from public.oauth_states where created_at < now() - interval '1 day';
$$;
revoke all on function app.own_retention from public, anon, authenticated;

-- Read views for the desktop app (owner-only via RLS).
create or replace view public.v_own_accounts with (security_invoker = true) as
select a.id as account_id, a.platform_id, a.handle, a.external_id, a.status, a.connected_at, a.last_sync_at,
       o.followers, o.views, o.likes, o.extra, o.observed_at
  from public.connected_accounts a
  left join lateral (select followers, views, likes, extra, observed_at from public.own_account_observations
                      where account_id = a.id order by observed_at desc limit 1) o on true;

create or replace view public.v_own_account_history with (security_invoker = true) as
select account_id, observed_at, followers, views, likes from public.own_account_observations;

create or replace view public.v_own_content with (security_invoker = true) as
select o.account_id, i.id as item_id, i.platform_id, i.content_type, i.title, i.url, i.thumbnail_url, i.published_at,
       o.views, o.likes, o.comments, o.shares, o.observed_at
  from public.content_items i
  join lateral (select account_id, views, likes, comments, shares, observed_at from public.own_content_observations
                 where item_id = i.id order by observed_at desc limit 1) o on true;

grant select on public.v_own_accounts, public.v_own_account_history, public.v_own_content to authenticated;
revoke all on public.v_own_accounts, public.v_own_account_history, public.v_own_content from anon;

-- Handles to track (owner's own, public). Editable later in Settings.
insert into public.app_state (owner_id, key, value)
select user_id, 'own_youtube_handle', '"@4fourqx"' from app.owner
on conflict (owner_id, key) do nothing;

select cron.schedule('collect-own', '23 */6 * * *', $$select app.invoke_function('collect-own')$$);
select cron.schedule('own-retention', '45 8 * * *', $$select app.own_retention()$$);
