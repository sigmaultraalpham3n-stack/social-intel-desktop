-- Lets Edge Functions confirm a signed-in caller is the owner (manual refresh). Service role only.
create or replace function public.svc_is_owner(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.owner where user_id = p_user_id);
$$;
revoke all on function public.svc_is_owner from public, anon, authenticated;
grant execute on function public.svc_is_owner to service_role;
