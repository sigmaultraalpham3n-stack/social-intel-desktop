-- Owners and co-owners see everyone's @ handle in People and Records (instead of the email under the name) and can
-- change someone's @ (with a required message, logged in Records). The 30-day rule is for the person, not admins.
-- Also: the person-facing wording is "display name" now, not "username".

create or replace function public.get_records() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v jsonb := public.get_records_base(); -- raises for anyone but the owner and co-owners
begin
  return jsonb_set(v, '{people}', coalesce((
    select jsonb_agg(r || jsonb_build_object(
             'isVip', (r->>'isVip')::boolean or app.perks_by_role((r->>'userId')::uuid),
             'isBeta', (r->>'isBeta')::boolean or app.perks_by_role((r->>'userId')::uuid),
             'perksByRole', app.perks_by_role((r->>'userId')::uuid),
             'locked', r->>'role' = 'owner' and (r->>'userId')::uuid is distinct from auth.uid(),
             'handle', (select p.handle from public.profiles p where p.user_id = (r->>'userId')::uuid))
           order by ord)
      from jsonb_array_elements(v->'people') with ordinality as t(r, ord)), '[]'::jsonb));
end;
$$;
revoke all on function public.get_records() from public, anon;
grant execute on function public.get_records() to authenticated;

create or replace function public.admin_set_handle(p_user uuid, p_handle text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_new text := btrim(regexp_replace(coalesce(p_handle, ''), '^@', ''));
  v_msg text := nullif(btrim(coalesce(p_message, '')), '');
  v_problem text;
begin
  perform app.require_manage(p_user);
  if v_msg is null then
    raise exception 'Write them a short message saying why.' using errcode = '22023';
  end if;
  if char_length(v_msg) > 500 then
    raise exception 'Keep the message under 500 characters.' using errcode = '22023';
  end if;
  select handle into v_old from public.profiles where user_id = p_user;
  v_problem := app.set_handle(p_user, v_new, auth.uid());
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  if v_old is not distinct from v_new then return v_new; end if;
  perform app.log_admin(auth.uid(), p_user, 'set_handle', jsonb_strip_nulls(jsonb_build_object('from', v_old, 'to', v_new, 'reason', v_msg)));
  perform app.send_message(auth.uid(), p_user, 'Your @ was changed',
    format('Your @ is now @%s%s. %s', v_new, case when v_old is not null then format(' (it was @%s)', v_old) else '' end, v_msg), 'rename');
  return v_new;
end;
$$;
revoke all on function public.admin_set_handle(uuid, text, text) from public, anon;
grant execute on function public.admin_set_handle(uuid, text, text) to authenticated;

create or replace function public.admin_rename(p_user uuid, p_name text, p_message text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_old text;
  v_new text := btrim(coalesce(p_name, ''));
  v_msg text := nullif(btrim(coalesce(p_message, '')), '');
  v_problem text;
begin
  perform app.require_manage(p_user);
  if v_msg is null then
    raise exception 'Write them a short message saying why.' using errcode = '22023';
  end if;
  if char_length(v_msg) > 500 then
    raise exception 'Keep the message under 500 characters.' using errcode = '22023';
  end if;
  select username into v_old from public.profiles where user_id = p_user;
  v_problem := app.set_username(p_user, v_new, auth.uid(), v_msg);
  if v_problem is not null then
    raise exception '%', v_problem using errcode = '22023';
  end if;
  perform app.log_admin(auth.uid(), p_user, 'rename', jsonb_strip_nulls(jsonb_build_object('from', v_old, 'to', v_new, 'reason', v_msg)));
  perform app.send_message(auth.uid(), p_user, 'Your display name was changed',
    format('Your display name is now %s%s. %s', v_new, case when v_old is not null then format(' (it was %s)', v_old) else '' end, v_msg), 'rename');
  return v_new;
end;
$$;
