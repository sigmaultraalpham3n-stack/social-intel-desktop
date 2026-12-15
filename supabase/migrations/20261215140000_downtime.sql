-- Downtime (2026-12-15).
--
-- Jackson asked for an owner/co-owner-only "Downtime" menu that pauses any page or feature (account linking included)
-- right away for everyone, covering it with a "being fixed" screen and an optional note, with every pause and
-- un-pause kept in the Records tab. Pauses live here so they reach every copy of the app without an update; the app
-- re-reads them every 20 seconds while it's open.
--
-- Feature ids are not a fixed list in the database (the app's list lives in packages/shared/src/downtime.ts), so a
-- new feature can be paused without another migration.

create table app.downtime (
  feature text primary key check (feature ~ '^[a-z][a-z0-9.-]{0,59}$'),
  note text check (note is null or char_length(note) <= 500),
  started_at timestamptz not null default now(),
  started_by uuid references auth.users (id) on delete set null,
  note_updated_at timestamptz
);
alter table app.downtime enable row level security;
alter table app.downtime force row level security;
revoke all on app.downtime from public, anon, authenticated;

/**
 * What's paused right now. Anyone may ask (the sign-in screen needs it for "Request access", before anyone is signed
 * in); it holds no personal data except who paused it, which only the owner and co-owners get.
 */
create or replace function public.downtime_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_admin boolean := coalesce((select app.is_admin()), false);
begin
  return jsonb_build_object(
    'isAdmin', v_admin,
    'paused', coalesce((
      select jsonb_agg(jsonb_build_object(
               'feature', d.feature, 'note', d.note, 'since', d.started_at,
               'by', case when v_admin then (select u.email::text from auth.users u where u.id = d.started_by) end)
             order by d.started_at)
        from app.downtime d), '[]'::jsonb));
end;
$$;

/**
 * Owner and co-owners: pause a feature (p_on true, with an optional note; calling it again on a paused feature just
 * changes the note) or bring it back (p_on false). Every change is written to the admin log for the Records tab.
 * p_label is the feature's name in the app, kept in the log so the history still reads well if a feature is renamed.
 */
create or replace function public.admin_set_downtime(p_feature text, p_on boolean, p_note text default null, p_label text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_label text := left(nullif(trim(coalesce(p_label, '')), ''), 80);
  v_old app.downtime;
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can use Downtime.' using errcode = '42501';
  end if;
  if p_feature is null or p_feature !~ '^[a-z][a-z0-9.-]{0,59}$' then
    raise exception 'That isn''t a feature Downtime knows.' using errcode = '22023';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'Keep the note under 500 characters.' using errcode = '22023';
  end if;

  select * into v_old from app.downtime where feature = p_feature;
  if p_on then
    if v_old.feature is null then
      insert into app.downtime (feature, note, started_by) values (p_feature, v_note, auth.uid());
      perform app.log_admin(auth.uid(), null, 'downtime_on', jsonb_build_object('feature', p_feature, 'label', v_label, 'note', v_note));
    elsif v_old.note is distinct from v_note then
      update app.downtime set note = v_note, note_updated_at = now() where feature = p_feature;
      perform app.log_admin(auth.uid(), null, 'downtime_note', jsonb_build_object('feature', p_feature, 'label', v_label, 'note', v_note));
    end if;
  elsif v_old.feature is not null then
    delete from app.downtime where feature = p_feature;
    perform app.log_admin(auth.uid(), null, 'downtime_off', jsonb_build_object(
      'feature', p_feature, 'label', v_label, 'note', v_old.note,
      'minutes', round(extract(epoch from (now() - v_old.started_at)) / 60)::int));
  end if;
  return public.downtime_status();
end;
$$;

/** Owner and co-owners: every pause, note change and un-pause, newest first (Records > Downtime). */
create or replace function public.admin_downtime_history(p_limit int default 300) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can read the records.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'at', l.at, 'actor', l.actor_email, 'targetId', null,
                                                       'target', null, 'action', l.action, 'detail', l.detail) order by l.at desc, l.id desc)
                     from (select * from public.admin_log
                            where action in ('downtime_on', 'downtime_off', 'downtime_note')
                            order by at desc, id desc limit least(greatest(coalesce(p_limit, 300), 1), 1000)) l), '[]'::jsonb);
end;
$$;

create index if not exists admin_log_downtime_idx on public.admin_log (at desc) where action in ('downtime_on', 'downtime_off', 'downtime_note');

revoke all on function public.downtime_status(), public.admin_set_downtime(text, boolean, text, text), public.admin_downtime_history(int) from public, anon;
grant execute on function public.downtime_status() to anon, authenticated;
grant execute on function public.admin_set_downtime(text, boolean, text, text), public.admin_downtime_history(int) to authenticated;
