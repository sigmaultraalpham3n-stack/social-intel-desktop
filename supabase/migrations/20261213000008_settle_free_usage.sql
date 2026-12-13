-- Free calls (est. cost 0, e.g. YouTube) are logged as 'free' at reserve time and settled
-- by the same code path as paid calls. Settling them must not fail: a successful free call
-- stays 'free'; a failed free call is marked 'failed'. Paid reservations behave as before.
create or replace function app.budget_settle(p_usage_id bigint, p_actual_cost numeric, p_succeeded boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare v_status text;
begin
  select status into v_status from public.api_usage where id = p_usage_id for update;
  if v_status = 'free' then
    if not p_succeeded then
      update public.api_usage set status = 'failed', settled_at = now() where id = p_usage_id;
    end if;
    return;
  end if;
  update public.api_usage
     set actual_cost_usd = case when p_succeeded then p_actual_cost else coalesce(p_actual_cost, 0) end,
         status = case when p_succeeded then 'charged' else 'failed' end,
         settled_at = now()
   where id = p_usage_id and status = 'reserved';
  if not found then raise exception 'Usage % is not an open reservation', p_usage_id; end if;
end;
$$;
revoke all on function app.budget_settle from public, anon, authenticated;
grant execute on function app.budget_settle to service_role;
