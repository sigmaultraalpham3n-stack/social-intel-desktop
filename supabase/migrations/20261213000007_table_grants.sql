-- Newer Supabase projects no longer give the API roles automatic table access
-- (default privileges only grant Dxtm). Grant exactly what each role needs.
-- Row Level Security still limits authenticated users to their own rows.

-- Service role (Edge Functions): full DML on app tables.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Signed-in owner (desktop app): DML, filtered by RLS policies.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Reference tables are read-only for the desktop app.
revoke insert, update, delete on public.platforms, public.content_types, public.genres,
  public.platform_capabilities from authenticated;

-- Anonymous callers get nothing.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- Same rules for tables created by later migrations.
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to service_role, authenticated;
alter default privileges for role postgres in schema public
  grant usage, select on sequences to service_role, authenticated;
alter default privileges for role postgres in schema public
  revoke all on tables from anon;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon;
