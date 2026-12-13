-- Public wrappers so Edge Functions (service role, PostgREST) can call budget functions.
-- Callable only by service_role; signed-in users and anonymous callers are refused.

create or replace function public.svc_budget_reserve(
  p_provider text, p_endpoint text, p_est_cost numeric, p_units integer default 1, p_job_run_id bigint default null
) returns bigint language sql security definer set search_path = '' as $$
  select app.budget_reserve(p_provider, p_endpoint, p_est_cost, p_units, p_job_run_id);
$$;

create or replace function public.svc_budget_settle(p_usage_id bigint, p_actual_cost numeric, p_succeeded boolean)
returns void language sql security definer set search_path = '' as $$
  select app.budget_settle(p_usage_id, p_actual_cost, p_succeeded);
$$;

revoke all on function public.svc_budget_reserve, public.svc_budget_settle from public, anon, authenticated;
grant execute on function public.svc_budget_reserve, public.svc_budget_settle to service_role;
