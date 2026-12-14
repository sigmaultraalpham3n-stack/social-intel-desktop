-- In-app feedback (Feedback tab). Written only by the send-feedback Edge Function (service role), which also emails
-- the owner with the subject tag "[SocialIntel Feedback]". The owner can read every row; nobody writes from the app
-- directly, so the function's checks (signed-in owner or viewer, length limits, 20 a day) can't be skipped.

create table public.feedback (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  user_email text,
  role text not null check (role in ('owner', 'viewer')),
  kind text not null check (kind in ('idea', 'bug', 'other')),
  message text not null check (char_length(message) between 5 and 4000),
  name text check (name is null or char_length(name) <= 80),
  app_version text check (app_version is null or char_length(app_version) <= 40),
  emailed_at timestamptz,
  email_error text
);
create index feedback_user_day on public.feedback (user_id, created_at desc);

alter table public.feedback enable row level security;
alter table public.feedback force row level security;
create policy feedback_owner_read on public.feedback for select to authenticated using ((select app.is_owner()));

revoke all on public.feedback from public, anon, authenticated;
grant select on public.feedback to authenticated;
grant select, insert, update on public.feedback to service_role;
