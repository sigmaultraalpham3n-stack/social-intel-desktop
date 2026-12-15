-- Update rollout (2026-12-15). Owner and co-owners decide when each new version reaches people:
-- beta testers (plus the owner and co-owners) first, hand-picked people any time, then everyone, each "now" or at a
-- set time, with a pause switch.
--
-- How it fits the release flow:
-- * The Release workflow publishes a new version on the download page as a "pre-release" by default ("held"). Copies
--   of the app before rollout controls (0.2.2 and older) and the website's download link only ever see the newest
--   normal release, so a held version reaches nobody.
-- * Copies with rollout controls ask my_update_check(<their version>) which versions they may install, then download
--   that version's release by its tag.
-- * When a version is out for everyone, the sync-releases Edge Function (every 10 minutes, or "Sync now" in the app)
--   turns its pre-release into the download page's latest release, so older copies and the website get it too. That
--   needs the Edge Function secret GITHUB_RELEASES_TOKEN; without it, only copies with rollout controls follow.
-- * A version with no rollout row is left as GitHub has it: "Everyone now" in the Release workflow keeps working the
--   old way.

-- ---------------------------------------------------------------- tables
create table app.update_rollouts (
  version text primary key check (version ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$'),
  -- Beta testers, the owner and co-owners get it from this time (null = not sent to them yet).
  beta_at timestamptz,
  -- Everyone gets it from this time (null = not yet).
  everyone_at timestamptz,
  -- Paused: nobody new gets it, whatever the times say (people who installed it keep it).
  paused boolean not null default false,
  note text check (note is null or char_length(note) <= 300),
  -- Last known state of the download page (written by sync-releases).
  github_public boolean,
  github_synced_at timestamptz,
  github_error text check (github_error is null or char_length(github_error) <= 300),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table app.update_rollouts enable row level security;
alter table app.update_rollouts force row level security;
revoke all on app.update_rollouts from public, anon, authenticated;

-- Hand-picked people who get a version early, as soon as they're added (unless it's paused).
create table app.update_rollout_people (
  version text not null references app.update_rollouts (version) on delete cascade on update cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  added_by uuid references auth.users (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (version, user_id)
);
alter table app.update_rollout_people enable row level security;
alter table app.update_rollout_people force row level security;
revoke all on app.update_rollout_people from public, anon, authenticated;

-- The version each person's app last reported, so the owner can see who has updated.
create table app.client_versions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  version text not null check (version ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$'),
  seen_at timestamptz not null default now()
);
alter table app.client_versions enable row level security;
alter table app.client_versions force row level security;
revoke all on app.client_versions from public, anon, authenticated;

-- ---------------------------------------------------------------- rules
-- May p_user install this version now?
create or replace function app.rollout_allows(r app.update_rollouts, p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not r.paused and (
    (r.everyone_at is not null and r.everyone_at <= now())
    or (r.beta_at is not null and r.beta_at <= now()
        and (app.is_beta(p_user) or app.role_of(p_user) in ('owner', 'co_owner')))
    or exists (select 1 from app.update_rollout_people p where p.version = r.version and p.user_id = p_user)
  );
$$;
revoke all on function app.rollout_allows(app.update_rollouts, uuid) from public, anon, authenticated;

-- Should the download page show this version to everyone (latest normal release)?
create or replace function app.rollout_public(r app.update_rollouts) returns boolean
language sql stable set search_path = '' as $$
  select not r.paused and r.everyone_at is not null and r.everyone_at <= now();
$$;
revoke all on function app.rollout_public(app.update_rollouts) from public, anon, authenticated;

/**
 * Called by the app's updater: records the version this person runs, and says which versions they may install
 * ("allowed") and which versions are held back from them ("blocked": the app must not take those, even if the download
 * page briefly shows one as the latest release). Versions with no rollout row are in neither list.
 */
create or replace function public.my_update_check(p_current text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or not ((select app.is_owner()) or (select app.is_viewer())) then
    return jsonb_build_object('allowed', '[]'::jsonb, 'blocked', '[]'::jsonb);
  end if;
  if p_current ~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$' then
    insert into app.client_versions (user_id, version) values (v_me, p_current)
    on conflict (user_id) do update set version = excluded.version, seen_at = now();
  end if;
  return jsonb_build_object(
    'allowed', coalesce((select jsonb_agg(r.version) from app.update_rollouts r where app.rollout_allows(r, v_me)), '[]'::jsonb),
    'blocked', coalesce((select jsonb_agg(r.version) from app.update_rollouts r where not app.rollout_allows(r, v_me)), '[]'::jsonb),
    'beta', app.is_beta(v_me));
end;
$$;
revoke all on function public.my_update_check(text) from public, anon;
grant execute on function public.my_update_check(text) to authenticated;

-- ---------------------------------------------------------------- owner / co-owner tools
create or replace function app.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can do that.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function app.require_admin() from public, anon, authenticated;

/**
 * Everything the Updates card shows: each rollout with its hand-picked people and how many people run it, everyone's
 * last reported version, and how many beta testers there are. Releases themselves come from the download page.
 */
create or replace function public.admin_get_rollouts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return jsonb_build_object(
    'rollouts', coalesce((select jsonb_agg(jsonb_build_object(
        'version', r.version, 'betaAt', r.beta_at, 'everyoneAt', r.everyone_at, 'paused', r.paused, 'note', r.note,
        'githubPublic', r.github_public, 'githubSyncedAt', r.github_synced_at, 'githubError', r.github_error,
        'updatedBy', (select u.email from auth.users u where u.id = r.updated_by), 'updatedAt', r.updated_at,
        'people', coalesce((select jsonb_agg(p.user_id order by p.added_at) from app.update_rollout_people p where p.version = r.version), '[]'::jsonb)
      ) order by string_to_array(r.version, '.')::int[] desc) from app.update_rollouts r), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(jsonb_build_object(
        'userId', u.id, 'email', u.email, 'role', app.role_of(u.id), 'isBeta', app.is_beta(u.id),
        'name', coalesce(v.name, (select a.name from app.access_requests a where a.user_id = u.id)),
        'version', c.version, 'seenAt', c.seen_at
      ) order by app.role_of(u.id) = 'owner' desc, app.role_of(u.id) = 'co_owner' desc, lower(u.email::text))
      from auth.users u
      left join app.viewer v on v.user_id = u.id
      left join app.client_versions c on c.user_id = u.id
      where app.role_of(u.id) in ('owner', 'co_owner', 'member')), '[]'::jsonb),
    'betaTesters', (select count(*) from app.account_status s where s.is_beta and app.role_of(s.user_id) in ('owner', 'co_owner', 'member'))
  );
end;
$$;

/**
 * Sets a version's rollout (all fields at once; the app sends the whole state). Times in the past mean "now".
 * Logged in the admin log as "rollout" (no person attached).
 */
create or replace function public.admin_set_rollout(p_version text, p_beta_at timestamptz, p_everyone_at timestamptz,
                                                    p_paused boolean default false, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := nullif(trim(left(p_note, 300)), '');
begin
  perform app.require_admin();
  if p_version is null or p_version !~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$' then
    raise exception 'That is not a version number like 0.3.0.' using errcode = '22023';
  end if;
  if p_beta_at is not null and p_everyone_at is not null and p_everyone_at < p_beta_at then
    -- Everyone before beta makes no sense: beta testers get it no later than everyone.
    p_beta_at := p_everyone_at;
  end if;
  insert into app.update_rollouts (version, beta_at, everyone_at, paused, note, updated_by, updated_at)
  values (p_version, p_beta_at, p_everyone_at, coalesce(p_paused, false), v_note, auth.uid(), now())
  on conflict (version) do update
    set beta_at = excluded.beta_at, everyone_at = excluded.everyone_at, paused = excluded.paused, note = excluded.note,
        updated_by = excluded.updated_by, updated_at = now();
  perform app.log_admin(auth.uid(), null, 'rollout', jsonb_strip_nulls(jsonb_build_object(
    'version', p_version, 'betaAt', p_beta_at, 'everyoneAt', p_everyone_at, 'paused', coalesce(p_paused, false))));
end;
$$;

/** Adds (p_add) or removes a hand-picked person for a version. Adding creates the rollout row if needed (held). */
create or replace function public.admin_rollout_person(p_version text, p_user uuid, p_add boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p_version is null or p_version !~ '^\d{1,4}\.\d{1,4}\.\d{1,4}$' then
    raise exception 'That is not a version number like 0.3.0.' using errcode = '22023';
  end if;
  if p_add then
    if app.role_of(p_user) not in ('owner', 'co_owner', 'member') then
      raise exception 'Only people who have access can get an update early.' using errcode = '22023';
    end if;
    insert into app.update_rollouts (version, updated_by) values (p_version, auth.uid()) on conflict (version) do nothing;
    insert into app.update_rollout_people (version, user_id, added_by) values (p_version, p_user, auth.uid())
    on conflict do nothing;
  else
    delete from app.update_rollout_people where version = p_version and user_id = p_user;
  end if;
  perform app.log_admin(auth.uid(), p_user, case when p_add then 'rollout_person_add' else 'rollout_person_remove' end,
    jsonb_build_object('version', p_version));
end;
$$;

revoke all on function public.admin_get_rollouts(), public.admin_set_rollout(text, timestamptz, timestamptz, boolean, text),
  public.admin_rollout_person(text, uuid, boolean) from public, anon;
grant execute on function public.admin_get_rollouts(), public.admin_set_rollout(text, timestamptz, timestamptz, boolean, text),
  public.admin_rollout_person(text, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------- sync-releases (Edge Function, service role)
-- Each rollout and whether the download page should show it to everyone right now.
create or replace function public.svc_rollouts() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('version', r.version, 'public', app.rollout_public(r), 'githubPublic', r.github_public)), '[]'::jsonb)
  from app.update_rollouts r;
$$;
create or replace function public.svc_rollout_synced(p_version text, p_public boolean, p_error text default null) returns void
language sql security definer set search_path = '' as $$
  update app.update_rollouts
     set github_public = coalesce(p_public, github_public), github_synced_at = now(), github_error = nullif(left(p_error, 300), '')
   where version = p_version;
$$;
revoke all on function public.svc_rollouts(), public.svc_rollout_synced(text, boolean, text) from public, anon, authenticated;
grant execute on function public.svc_rollouts(), public.svc_rollout_synced(text, boolean, text) to service_role;

select cron.schedule('sync-releases', '*/10 * * * *', $$select app.invoke_function('sync-releases')$$);
