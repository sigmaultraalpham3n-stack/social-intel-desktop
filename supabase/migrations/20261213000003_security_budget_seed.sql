-- Owner claim, row level security, budget enforcement and reference seed data.

-- ---------------------------------------------------------------- budget tables
create table public.budget_limits (
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  scope text not null,                          -- 'total' or a provider id ('x','anthropic','apify',...)
  monthly_cap_usd numeric(10,2) not null check (monthly_cap_usd >= 0),
  warn_pcts int[] not null default '{50,80,95}',
  updated_at timestamptz not null default now(),
  primary key (owner_id, scope),
  -- The project's hard ceiling. Raising it requires a deliberate migration.
  constraint total_hard_ceiling check (scope <> 'total' or monthly_cap_usd <= 20)
);

create table public.api_usage (
  id bigint generated always as identity primary key,
  owner_id uuid not null default app.owner_id() references auth.users (id) on delete cascade,
  provider text not null,
  endpoint text not null,
  units integer not null default 1,
  est_cost_usd numeric(12,6) not null check (est_cost_usd >= 0),
  actual_cost_usd numeric(12,6) check (actual_cost_usd >= 0),
  status text not null check (status in ('reserved','charged','blocked','failed','free')),
  reason text,
  job_run_id bigint references public.job_runs (id) on delete set null,
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index api_usage_month on public.api_usage (owner_id, provider, created_at);

-- ---------------------------------------------------------------- owner claim
-- The first account created becomes the owner. Disable public sign-ups in Supabase after creating it.
create or replace function app.claim_owner() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from app.owner) then
    insert into app.owner (user_id) values (new.id);
    insert into public.budget_limits (owner_id, scope, monthly_cap_usd) values
      (new.id, 'total', 20), (new.id, 'x', 7), (new.id, 'anthropic', 4),
      (new.id, 'apify', 0), (new.id, 'scrapecreators', 0);
    insert into public.app_state (owner_id, key, value) values
      (new.id, 'monitoring_enabled', 'true'::jsonb),
      (new.id, 'optional_paid_enabled', 'true'::jsonb);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created_claim_owner
  after insert on auth.users for each row execute function app.claim_owner();

-- ---------------------------------------------------------------- RLS
do $$
declare t record;
begin
  -- Owner-scoped tables: full access only to the owner's own rows.
  for t in
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'owner_id'
    where n.nspname = 'public' and c.relkind = 'r'
  loop
    execute format('alter table public.%I enable row level security', t.relname);
    execute format('alter table public.%I force row level security', t.relname);
    execute format($p$create policy owner_all on public.%I for all to authenticated
                     using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))$p$, t.relname);
  end loop;
end $$;

-- Reference tables: readable by the signed-in owner, writable only by server-side code.
alter table public.platforms enable row level security;
alter table public.content_types enable row level security;
alter table public.genres enable row level security;
alter table public.platform_capabilities enable row level security;
create policy read_all on public.platforms for select to authenticated using (true);
create policy read_all on public.content_types for select to authenticated using (true);
create policy read_all on public.genres for select to authenticated using (true);
create policy read_all on public.platform_capabilities for select to authenticated using (true);
-- The owner may add custom genres.
create policy add_custom on public.genres for insert to authenticated
  with check (is_custom and exists (select 1 from app.owner o where o.user_id = (select auth.uid())));

-- Usage ledger and limits: owner can read; only the server writes usage. Owner may lower/raise provider caps.
drop policy owner_all on public.api_usage;
create policy owner_read on public.api_usage for select to authenticated using (owner_id = (select auth.uid()));
revoke all on schema app from anon;

-- ---------------------------------------------------------------- budget functions
-- Atomically reserve spend before a paid call. Returns the usage id, or NULL if blocked (a 'blocked' row is logged).
create or replace function app.budget_reserve(
  p_provider text, p_endpoint text, p_est_cost numeric, p_units integer default 1, p_job_run_id bigint default null
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := app.owner_id();
  v_month timestamptz := date_trunc('month', now() at time zone 'utc') at time zone 'utc';
  v_total_cap numeric; v_provider_cap numeric; v_total_spent numeric; v_provider_spent numeric;
  v_optional boolean; v_id bigint; v_reason text;
begin
  if v_owner is null then raise exception 'No owner configured'; end if;
  if p_est_cost is null or p_est_cost < 0 then raise exception 'Invalid cost estimate'; end if;

  if p_est_cost = 0 then
    insert into public.api_usage (owner_id, provider, endpoint, units, est_cost_usd, actual_cost_usd, status, job_run_id, settled_at)
    values (v_owner, p_provider, p_endpoint, p_units, 0, 0, 'free', p_job_run_id, now()) returning id into v_id;
    return v_id;
  end if;

  -- Serialize concurrent reservations for this owner.
  perform 1 from public.budget_limits where owner_id = v_owner and scope = 'total' for update;
  select monthly_cap_usd into v_total_cap from public.budget_limits where owner_id = v_owner and scope = 'total';
  select monthly_cap_usd into v_provider_cap from public.budget_limits where owner_id = v_owner and scope = p_provider;
  select coalesce((value)::boolean, true) into v_optional from public.app_state where owner_id = v_owner and key = 'optional_paid_enabled';

  select coalesce(sum(coalesce(actual_cost_usd, est_cost_usd)), 0) into v_total_spent
    from public.api_usage where owner_id = v_owner and created_at >= v_month and status in ('reserved','charged');
  select coalesce(sum(coalesce(actual_cost_usd, est_cost_usd)), 0) into v_provider_spent
    from public.api_usage where owner_id = v_owner and provider = p_provider and created_at >= v_month and status in ('reserved','charged');

  if v_total_cap is null then v_reason := 'no total budget configured';
  elsif v_provider_cap is null then v_reason := 'no budget configured for provider';
  elsif v_optional is false then v_reason := 'optional paid requests disabled';
  elsif v_provider_spent + p_est_cost > v_provider_cap then v_reason := 'provider monthly cap reached';
  elsif v_total_spent + p_est_cost > v_total_cap then v_reason := 'total monthly cap reached';
  end if;

  if v_reason is not null then
    insert into public.api_usage (owner_id, provider, endpoint, units, est_cost_usd, status, reason, job_run_id, settled_at)
    values (v_owner, p_provider, p_endpoint, p_units, p_est_cost, 'blocked', v_reason, p_job_run_id, now());
    return null;
  end if;

  insert into public.api_usage (owner_id, provider, endpoint, units, est_cost_usd, status, job_run_id)
  values (v_owner, p_provider, p_endpoint, p_units, p_est_cost, 'reserved', p_job_run_id) returning id into v_id;
  return v_id;
end;
$$;

-- Settle a reservation with the actual cost (or release it if the call failed without charge).
create or replace function app.budget_settle(p_usage_id bigint, p_actual_cost numeric, p_succeeded boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.api_usage
     set actual_cost_usd = case when p_succeeded then p_actual_cost else coalesce(p_actual_cost, 0) end,
         status = case when p_succeeded then 'charged' else 'failed' end,
         settled_at = now()
   where id = p_usage_id and status = 'reserved';
  if not found then raise exception 'Usage % is not an open reservation', p_usage_id; end if;
end;
$$;

-- Month-to-date spend per scope, for the Settings > Budget screen.
create or replace function public.budget_status()
returns table (scope text, monthly_cap_usd numeric, spent_usd numeric, pct numeric)
language sql stable security invoker set search_path = '' as $$
  with month as (select date_trunc('month', now() at time zone 'utc') at time zone 'utc' as start),
  usage as (
    select provider, sum(coalesce(actual_cost_usd, est_cost_usd)) as spent
      from public.api_usage, month
     where created_at >= month.start and status in ('reserved','charged')
     group by provider
  )
  select b.scope, b.monthly_cap_usd,
         coalesce(case when b.scope = 'total' then (select sum(spent) from usage) else u.spent end, 0) as spent_usd,
         case when b.monthly_cap_usd = 0 then null
              else round(100 * coalesce(case when b.scope = 'total' then (select sum(spent) from usage) else u.spent end, 0) / b.monthly_cap_usd, 1) end
    from public.budget_limits b left join usage u on u.provider = b.scope
   order by b.scope = 'total' desc, b.scope;
$$;

revoke all on function app.budget_reserve, app.budget_settle, app.claim_owner, app.owner_id from public, anon, authenticated;
grant usage on schema app to authenticated, service_role;
-- owner_id() is the column default everywhere; for a signed-in user it simply returns auth.uid().
grant execute on function app.owner_id to authenticated;
grant execute on function app.budget_reserve, app.budget_settle, app.owner_id to service_role;
grant execute on function public.budget_status to authenticated;

-- ---------------------------------------------------------------- seed reference data (real reference values, not analytics)
insert into public.platforms (id, display_name) values
  ('youtube','YouTube'),('twitch','Twitch'),('x','X'),('threads','Threads'),('instagram','Instagram'),
  ('facebook','Facebook'),('pinterest','Pinterest'),('tiktok','TikTok'),('reddit','Reddit');

insert into public.content_types (id) values
  ('video'),('post'),('reel'),('short'),('image'),('hashtag'),('sound'),('audio'),('comment'),('discussion'),('livestream'),('vod');

insert into public.genres (slug, name) values
  ('gaming','Gaming'),('technology','Technology'),('artificial-intelligence','Artificial Intelligence'),
  ('entertainment','Entertainment'),('movies-tv','Movies and Television'),('music','Music'),('sports','Sports'),
  ('news','News'),('politics','Politics'),('fashion','Fashion'),('beauty','Beauty'),('fitness','Fitness'),
  ('health-wellness','Health and Wellness'),('food','Food'),('travel','Travel'),('automotive','Automotive'),
  ('finance','Finance'),('business','Business'),('education','Education'),('lifestyle','Lifestyle'),
  ('science','Science'),('anime','Anime'),('esports','Gaming Esports'),('internet-culture','Internet Culture'),
  ('comedy','Comedy'),('other','Other');
update public.genres set parent_id = (select id from public.genres where slug = 'gaming') where slug = 'esports';

-- Capability matrix from docs/integrations/PLATFORM_INTEGRATION_MATRIX.md (2026-12-13). Adapters re-check at runtime.
insert into public.platform_capabilities (platform_id, capability, status, note) values
  ('youtube','discover','available','Data API v3 charts, free 10k units/day'),
  ('youtube','own','available','YouTube Analytics API'),
  ('twitch','discover','available','Helix API, free'),
  ('twitch','own','available','Helix with user token'),
  ('x','discover','paid','Pay-per-use, $0.005 per post read'),
  ('x','own','paid','Owned reads $0.001'),
  ('threads','discover','needs_approval','threads_keyword_search app review'),
  ('threads','own','available','Threads insights'),
  ('instagram','discover','needs_approval','Instagram Public Content Access app review; 30 hashtags/7 days'),
  ('instagram','own','available','Business/Creator account insights'),
  ('facebook','discover','unavailable','Page Public Content Access needs business verification'),
  ('facebook','own','available','Own Page insights'),
  ('pinterest','discover','needs_approval','Trends endpoint for partners'),
  ('pinterest','own','available','Own account analytics'),
  ('tiktok','discover','unavailable','Research API is academic-only; third-party off by owner decision'),
  ('tiktok','own','available','Display API'),
  ('reddit','discover','unavailable','New public API access closed 2026-10-31'),
  ('reddit','own','unavailable','No public API for new developers');
