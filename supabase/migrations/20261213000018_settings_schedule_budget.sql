-- Settings the owner can change from the desktop app:
--  * collection schedules (only from a fixed list of safe intervals, well inside free API quotas)
--  * budget caps (total can never exceed the $20 hard ceiling; a provider cap can never exceed the total)

create or replace function app.schedule_options(p_job text) returns int[]
language sql immutable set search_path = '' as $$
  select case p_job
    when 'collect-youtube' then array[60, 120, 180, 360, 720, 1440]
    when 'collect-twitch'  then array[30, 60, 120, 180, 360]
    when 'collect-own'     then array[180, 360, 720, 1440]
  end;
$$;

-- Cron expression for an interval. Each job keeps its own minute so jobs never start together.
create or replace function app.schedule_cron(p_job text, p_minutes int) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_minutes = 30 then format('%s,%s * * * *', m, m + 30)
    when p_minutes = 60 then format('%s * * * *', m)
    when p_minutes < 1440 then format('%s */%s * * *', m, p_minutes / 60)
    else format('%s 8 * * *', m) end
  from (select case p_job when 'collect-youtube' then 7 when 'collect-twitch' then 15 else 23 end as m) x;
$$;

create or replace function public.set_collection_schedule(p_job text, p_every_minutes int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := (select user_id from app.owner limit 1);
  v_cron text;
begin
  if auth.uid() is null or auth.uid() is distinct from v_owner then
    raise exception 'only the owner can change schedules' using errcode = '42501';
  end if;
  if app.schedule_options(p_job) is null then raise exception 'unknown job %', p_job using errcode = '22023'; end if;
  if not (p_every_minutes = any (app.schedule_options(p_job))) then
    raise exception 'interval % is not allowed for %', p_every_minutes, p_job using errcode = '22023';
  end if;
  v_cron := app.schedule_cron(p_job, p_every_minutes);
  perform cron.schedule(p_job, v_cron, format('select app.invoke_function(%L)', p_job));
  insert into public.app_state (owner_id, key, value) values (v_owner, 'collection_schedule', jsonb_build_object(p_job, p_every_minutes))
  on conflict (owner_id, key) do update set value = public.app_state.value || excluded.value, updated_at = now();
  return jsonb_build_object('job', p_job, 'every_minutes', p_every_minutes, 'cron', v_cron);
end;
$$;
revoke all on function public.set_collection_schedule from public, anon;
grant execute on function public.set_collection_schedule to authenticated;

create or replace function public.get_collection_schedules()
returns table (job text, every_minutes int, options int[], cron text)
language sql stable security definer set search_path = '' as $$
  select j.job,
         coalesce((select (s.value->>j.job)::int from public.app_state s
                    where s.owner_id = auth.uid() and s.key = 'collection_schedule'), j.def),
         app.schedule_options(j.job),
         (select c.schedule from cron.job c where c.jobname = j.job)
    from (values ('collect-youtube', 180), ('collect-twitch', 60), ('collect-own', 360)) j(job, def)
   where auth.uid() = (select user_id from app.owner limit 1);
$$;
revoke all on function public.get_collection_schedules from public, anon;
grant execute on function public.get_collection_schedules to authenticated;

create or replace function public.set_budget_cap(p_scope text, p_cap numeric) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_total numeric;
begin
  if p_cap is null or p_cap < 0 or p_cap > 20 then
    raise exception 'cap must be between $0 and $20' using errcode = '22023';
  end if;
  if p_scope = 'total' then
    if exists (select 1 from public.budget_limits where scope <> 'total' and monthly_cap_usd > p_cap) then
      raise exception 'lower the provider caps first: one is above $%', p_cap using errcode = '22023';
    end if;
  else
    select monthly_cap_usd into v_total from public.budget_limits where scope = 'total';
    if p_cap > coalesce(v_total, 0) then
      raise exception 'a provider cap cannot be above the total cap ($%)', v_total using errcode = '22023';
    end if;
  end if;
  update public.budget_limits set monthly_cap_usd = round(p_cap, 2), updated_at = now() where scope = p_scope;
  if not found then raise exception 'unknown budget %', p_scope using errcode = '22023'; end if;
end;
$$;
revoke all on function public.set_budget_cap from public, anon;
grant execute on function public.set_budget_cap to authenticated;
