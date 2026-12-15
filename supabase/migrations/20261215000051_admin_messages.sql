-- Messages from the owner and co-owners (2026-12-15).
--
-- 1. To everyone ("broadcast"): shown at the top of every person's Overview until an owner or co-owner ends it.
--    People can't dismiss it (Jackson: "mandatory to show in the overview"); opening the Overview marks it read so
--    admins see how many have seen it.
-- 2. To one person ("direct", or "rename" when it explains a username change): shown on their Overview until they
--    press "Got it".
-- Every send and end is in the admin log (migration 000050).

create table public.admin_messages (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  created_by_email text,
  -- Null = everyone.
  target_id uuid references auth.users (id) on delete cascade,
  kind text not null check (kind in ('broadcast', 'direct', 'rename')),
  title text not null check (char_length(title) between 1 and 80),
  body text not null check (char_length(body) between 1 and 1000),
  ended_at timestamptz,
  ended_by uuid references auth.users (id) on delete set null,
  check ((kind = 'broadcast') = (target_id is null))
);
create index admin_messages_target on public.admin_messages (target_id, created_at desc);
alter table public.admin_messages enable row level security;
alter table public.admin_messages force row level security;
revoke all on public.admin_messages from public, anon, authenticated;

create table public.message_reads (
  message_id bigint not null references public.admin_messages (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  dismissed_at timestamptz,
  primary key (message_id, user_id)
);
alter table public.message_reads enable row level security;
alter table public.message_reads force row level security;
revoke all on public.message_reads from public, anon, authenticated;

/**
 * Internal: sends a message (p_target null = everyone) and logs it. Used by admin_send_message and by the admin
 * username change (kind 'rename'). Callers check permissions first.
 */
create or replace function app.send_message(p_actor uuid, p_target uuid, p_title text, p_body text, p_kind text default null) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_id bigint;
  v_kind text := coalesce(p_kind, case when p_target is null then 'broadcast' else 'direct' end);
  v_title text := nullif(trim(p_title), '');
  v_body text := nullif(trim(p_body), '');
begin
  if v_title is null or v_body is null then
    raise exception 'Write a title and a message.' using errcode = '22023';
  end if;
  if char_length(v_title) > 80 or char_length(v_body) > 1000 then
    raise exception 'Keep the title under 80 and the message under 1000 characters.' using errcode = '22023';
  end if;
  if v_kind = 'broadcast' and (select count(*) from public.admin_messages where kind = 'broadcast' and ended_at is null) >= 5 then
    raise exception 'Only 5 messages to everyone can show at once. End one first.' using errcode = '23505';
  end if;
  insert into public.admin_messages (created_by, created_by_email, target_id, kind, title, body)
  values (p_actor, (select email::text from auth.users where id = p_actor), p_target, v_kind, v_title, v_body)
  returning id into v_id;
  perform app.log_admin(p_actor, p_target, case when p_target is null then 'broadcast' else 'message' end,
    jsonb_build_object('messageId', v_id, 'title', v_title, 'kind', v_kind));
  return v_id;
end;
$$;
revoke all on function app.send_message(uuid, uuid, text, text, text) from public, anon, authenticated;

/** Owner and co-owners: send to everyone (p_target null) or to one person who has a login. */
create or replace function public.admin_send_message(p_target uuid, p_title text, p_body text) returns bigint
language plpgsql security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can send messages.' using errcode = '42501';
  end if;
  if p_target is not null and app.role_of(p_target) is null then
    raise exception 'Only the owner or a co-owner can send messages to that login.' using errcode = '42501';
  end if;
  return app.send_message(auth.uid(), p_target, p_title, p_body);
end;
$$;

/** Owner and co-owners: stop showing a message (to everyone or to one person). */
create or replace function public.admin_end_message(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_m public.admin_messages;
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can do that.' using errcode = '42501';
  end if;
  update public.admin_messages set ended_at = now(), ended_by = auth.uid() where id = p_id and ended_at is null returning * into v_m;
  if v_m.id is not null then
    perform app.log_admin(auth.uid(), v_m.target_id, case when v_m.target_id is null then 'broadcast_end' else 'message_end' end,
      jsonb_build_object('messageId', v_m.id, 'title', v_m.title));
  end if;
end;
$$;

/** Owner and co-owners: recent messages with how many people have seen them. */
create or replace function public.admin_list_messages(p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can read sent messages.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(x order by (x->>'createdAt') desc) from (
    select jsonb_build_object(
      'id', m.id, 'createdAt', m.created_at, 'from', m.created_by_email, 'kind', m.kind,
      'targetId', m.target_id, 'target', (select u.email from auth.users u where u.id = m.target_id),
      'title', m.title, 'body', m.body, 'endedAt', m.ended_at,
      'seen', (select count(*) from public.message_reads r where r.message_id = m.id),
      'dismissed', (select count(*) from public.message_reads r where r.message_id = m.id and r.dismissed_at is not null),
      'audience', case when m.target_id is null then (select count(*) from app.viewer) + 1 else 1 end) as x
    from public.admin_messages m
    order by m.created_at desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500)) s), '[]'::jsonb);
end;
$$;

/**
 * The signed-in person's messages for the Overview: every message to everyone that hasn't been ended, and their
 * own messages they haven't dismissed. Marks them seen.
 */
create or replace function public.my_messages() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_out jsonb;
begin
  if v_uid is null or not ((select app.is_owner()) or (select app.is_viewer())) then
    return '[]'::jsonb;
  end if;
  -- 'from' is the sender's role, not their email (members never see admins' emails).
  select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'createdAt', m.created_at, 'kind', m.kind,
                                               'from', case when m.created_by = (select user_id from app.owner limit 1) then 'the owner' else 'a co-owner' end,
                                               'title', m.title, 'body', m.body, 'seenBefore', r.read_at is not null)
                            order by (m.kind = 'broadcast') desc, m.created_at desc, m.id desc), '[]'::jsonb)
    into v_out
    from public.admin_messages m
    left join public.message_reads r on r.message_id = m.id and r.user_id = v_uid
   where m.ended_at is null
     and (m.target_id is null or (m.target_id = v_uid and r.dismissed_at is null))
     and m.created_at > now() - interval '180 days';
  insert into public.message_reads (message_id, user_id)
  select m.id, v_uid from public.admin_messages m
   where m.ended_at is null and (m.target_id is null or m.target_id = v_uid)
  on conflict do nothing;
  return v_out;
end;
$$;

/** "Got it" on a message to you. Messages to everyone can't be dismissed: they stay until an admin ends them. */
create or replace function public.dismiss_message(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid();
begin
  if not exists (select 1 from public.admin_messages where id = p_id and target_id = v_uid) then
    raise exception 'Messages to everyone stay until the owner ends them.' using errcode = '42501';
  end if;
  insert into public.message_reads (message_id, user_id, dismissed_at) values (p_id, v_uid, now())
  on conflict (message_id, user_id) do update set dismissed_at = now();
end;
$$;

revoke all on function public.admin_send_message(uuid, text, text), public.admin_end_message(bigint), public.admin_list_messages(int),
  public.my_messages(), public.dismiss_message(bigint) from public, anon;
grant execute on function public.admin_send_message(uuid, text, text), public.admin_end_message(bigint), public.admin_list_messages(int),
  public.my_messages(), public.dismiss_message(bigint) to authenticated;
