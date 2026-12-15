-- VIP payments, $2.99 a month (2026-12-15).
--
-- Jackson chose (2026-12-15) to build this with no payment provider signed up yet: the app shows no Buy button until
-- the owner pastes a payment link in Settings. The flow, once a provider is set up (Stripe Payment Link recommended):
--   1. A person presses "Get VIP" in the app; it opens the payment page with their user id attached
--      (client_reference_id) and their email filled in.
--   2. The provider calls the vip-webhook Edge Function (signature checked). It records the payment here.
--   3. The person gets the "+" (account_status.vip_pending) and every owner and co-owner gets an alert with their
--      username and email. VIP is NOT switched on automatically: an owner or co-owner presses Grant VIP (000050), which
--      clears the "+" and logs the grant.
--   Renewals are recorded (no "+" when they're already VIP); cancellations and refunds are recorded and alerted, and
--   an admin decides whether to switch VIP off.

-- ---------------------------------------------------------------- settings (one row)
create table app.vip_config (
  singleton boolean primary key default true check (singleton),
  -- The provider's payment page, e.g. https://buy.stripe.com/... Null = no Buy button in the app.
  payment_link text check (payment_link is null or (payment_link ~ '^https://[A-Za-z0-9.-]+/[A-Za-z0-9/_.?=&%-]*$' and char_length(payment_link) <= 300)),
  -- Where a subscriber manages or cancels (e.g. Stripe's customer portal link). Optional.
  manage_link text check (manage_link is null or (manage_link ~ '^https://[A-Za-z0-9.-]+/[A-Za-z0-9/_.?=&%-]*$' and char_length(manage_link) <= 300)),
  price_cents int not null default 299 check (price_cents between 50 and 10000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
insert into app.vip_config (singleton) values (true);
alter table app.vip_config enable row level security;
alter table app.vip_config force row level security;
revoke all on app.vip_config from public, anon, authenticated;

alter table app.account_status
  add column vip_customer_id text check (vip_customer_id is null or char_length(vip_customer_id) <= 100),
  add column vip_subscription_id text check (vip_subscription_id is null or char_length(vip_subscription_id) <= 100);
create unique index account_status_customer on app.account_status (vip_customer_id) where vip_customer_id is not null;

-- ---------------------------------------------------------------- payment records
create table public.vip_payments (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  user_id uuid references auth.users (id) on delete set null,
  -- Snapshots, so the record still says who paid if they change their username or email later.
  email text,
  username text,
  provider text not null default 'stripe' check (provider ~ '^[a-z]{2,20}$'),
  -- The provider's event id: a repeated webhook delivery is recorded once.
  event_id text not null unique check (char_length(event_id) <= 200),
  kind text not null check (kind in ('paid', 'renewed', 'cancelled', 'refunded')),
  amount_cents int check (amount_cents is null or amount_cents between 0 and 1000000),
  currency text check (currency is null or currency ~ '^[a-z]{3}$'),
  matched boolean not null default true
);
create index vip_payments_user on public.vip_payments (user_id, created_at desc);
alter table public.vip_payments enable row level security;
alter table public.vip_payments force row level security;
revoke all on public.vip_payments from public, anon, authenticated;
grant select, insert on public.vip_payments to service_role;

-- ---------------------------------------------------------------- webhook (service role only)
/**
 * Records one provider event. Finds the person by user id (from the payment link), then by customer id (renewals,
 * cancellations), then by email. Returns what it did: 'duplicate', 'recorded' or 'unmatched'.
 */
create or replace function public.svc_record_vip_event(
  p_event_id text, p_kind text, p_user uuid, p_email text, p_amount_cents int, p_currency text,
  p_customer text default null, p_subscription text default null, p_provider text default 'stripe'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid;
  v_email text := lower(nullif(trim(p_email), ''));
  v_username text;
  v_was_vip boolean;
  v_who text;
  v_title text;
  v_body text;
  v_admin uuid;
begin
  if p_kind not in ('paid', 'renewed', 'cancelled', 'refunded') then
    raise exception 'unknown kind %', p_kind using errcode = '22023';
  end if;
  if exists (select 1 from public.vip_payments where event_id = p_event_id) then return 'duplicate'; end if;

  -- Who is it? Only accept a user id that is one of the app's people.
  if p_user is not null and app.role_of(p_user) in ('owner', 'co_owner', 'member') then v_user := p_user; end if;
  if v_user is null and p_customer is not null then
    select user_id into v_user from app.account_status where vip_customer_id = p_customer;
  end if;
  if v_user is null and v_email is not null then
    select u.id into v_user from auth.users u where lower(u.email) = v_email and app.role_of(u.id) in ('owner', 'co_owner', 'member') limit 1;
  end if;

  if v_user is not null then
    v_email := coalesce((select email::text from auth.users where id = v_user), v_email);
    if to_regclass('public.profiles') is not null then
      execute 'select username::text from public.profiles where user_id = $1' into v_username using v_user;
    end if;
  end if;

  insert into public.vip_payments (user_id, email, username, provider, event_id, kind, amount_cents, currency, matched)
  values (v_user, v_email, v_username, p_provider, p_event_id, p_kind, p_amount_cents, lower(p_currency), v_user is not null);

  v_who := coalesce(v_username, split_part(coalesce(v_email, 'someone'), '@', 1));
  if v_user is not null then
    insert into app.account_status (user_id) values (v_user) on conflict (user_id) do nothing;
    select is_vip into v_was_vip from app.account_status where user_id = v_user;
    if p_kind in ('paid', 'renewed') then
      update app.account_status
         set vip_paid_at = now(),
             vip_pending = case when is_vip then vip_pending else true end,
             vip_cancelled_at = null,
             vip_customer_id = coalesce(p_customer, vip_customer_id),
             vip_subscription_id = coalesce(p_subscription, vip_subscription_id),
             updated_at = now()
       where user_id = v_user;
    else
      update app.account_status set vip_cancelled_at = now(), vip_pending = false, updated_at = now() where user_id = v_user;
    end if;
    perform app.log_admin(null, v_user, case when p_kind in ('paid', 'renewed') then 'vip_paid' else 'vip_cancelled' end,
      jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'amount', round(p_amount_cents / 100.0, 2), 'currency', p_currency, 'email', v_email, 'username', v_username)));
  end if;

  -- Tell every owner and co-owner (Notifications tab + desktop pop-up).
  v_title := case
    when v_user is null then 'VIP payment from an unknown account'
    when p_kind = 'paid' and not coalesce(v_was_vip, false) then format('%s paid for VIP', v_who)
    when p_kind in ('paid', 'renewed') then format('%s renewed VIP', v_who)
    when p_kind = 'cancelled' then format('%s cancelled VIP', v_who)
    else format('%s was refunded for VIP', v_who) end;
  v_body := case
    when v_user is null then format('A %s payment came in for %s, but it doesn''t match anyone in the app. Check the payment provider.', p_kind, coalesce(v_email, 'an unknown email'))
    when p_kind = 'paid' and not coalesce(v_was_vip, false) then format('Username: %s. Email: %s. Open Settings > People or Records and press Grant VIP.', coalesce(v_username, 'not chosen yet'), coalesce(v_email, 'Not available'))
    when p_kind in ('paid', 'renewed') then format('Username: %s. Email: %s. They are already VIP; nothing to do.', coalesce(v_username, 'not chosen yet'), coalesce(v_email, 'Not available'))
    else format('Username: %s. Email: %s. Switch VIP off in Records if you want to.', coalesce(v_username, 'not chosen yet'), coalesce(v_email, 'Not available')) end;
  for v_admin in
    select user_id from app.owner union select user_id from app.viewer where role = 'co_owner'
  loop
    insert into public.alerts (owner_id, rule_kind, entity_type, entity_id, importance, title, body, dedupe_key)
    values (v_admin, 'vip_payment', 'user', coalesce(v_user::text, 'unknown'), 3, v_title, v_body, 'vip:' || p_event_id)
    on conflict do nothing;
  end loop;
  return case when v_user is null then 'unmatched' else 'recorded' end;
end;
$$;
revoke all on function public.svc_record_vip_event(text, text, uuid, text, int, text, text, text, text) from public, anon, authenticated;
grant execute on function public.svc_record_vip_event(text, text, uuid, text, int, text, text, text, text) to service_role;

-- ---------------------------------------------------------------- app
/** What the Get VIP button needs: the payment page (null = no button), the manage page and the price. */
create or replace function public.vip_offer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('paymentLink', c.payment_link, 'manageLink', c.manage_link, 'priceCents', c.price_cents)
    from app.vip_config c
   where (select app.is_owner()) or (select app.is_viewer());
$$;

/** Owner only (the money goes to the owner's account): set or clear the payment and manage links. */
create or replace function public.admin_set_vip_links(p_payment text, p_manage text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not (select app.is_owner()) then
    raise exception 'Only the owner can change the payment link.' using errcode = '42501';
  end if;
  update app.vip_config
     set payment_link = nullif(trim(p_payment), ''), manage_link = nullif(trim(p_manage), ''), updated_at = now(), updated_by = auth.uid();
  return public.vip_offer();
exception when check_violation then
  raise exception 'Paste the full https:// link from your payment provider.' using errcode = '22023';
end;
$$;

/** Owner and co-owners: payment records, newest first (optionally one person's). */
create or replace function public.admin_vip_payments(p_user uuid default null, p_limit int default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (select app.is_admin()) then
    raise exception 'Only the owner or a co-owner can see payments.' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'at', p.created_at, 'userId', p.user_id, 'email', p.email, 'username', p.username,
                                                       'kind', p.kind, 'amountCents', p.amount_cents, 'currency', p.currency, 'matched', p.matched,
                                                       'provider', p.provider) order by p.created_at desc, p.id desc)
                     from (select * from public.vip_payments where p_user is null or user_id = p_user
                            order by created_at desc, id desc limit least(greatest(coalesce(p_limit, 200), 1), 1000)) p), '[]'::jsonb);
end;
$$;

revoke all on function public.vip_offer(), public.admin_set_vip_links(text, text), public.admin_vip_payments(uuid, int) from public, anon;
grant execute on function public.vip_offer(), public.admin_set_vip_links(text, text), public.admin_vip_payments(uuid, int) to authenticated;
