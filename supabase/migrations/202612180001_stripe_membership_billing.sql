-- Stripe Billing columns on the shared server-only membership ledger.
-- Keeps Apple IAP, complimentary grants, and Stripe web billing synchronized on one account.
-- Service/server DB role only — no anon or authenticated client write policies.

alter table public.membership_accounts
  add column if not exists stripe_customer_id text,
  add column if not exists stripe_subscription_id text,
  add column if not exists stripe_price_id text,
  add column if not exists billing_provider text,
  add column if not exists cancel_at_period_end boolean not null default false,
  add column if not exists current_period_end timestamptz;

create unique index if not exists membership_accounts_stripe_customer_id_uidx
  on public.membership_accounts (stripe_customer_id)
  where stripe_customer_id is not null;

create unique index if not exists membership_accounts_stripe_subscription_id_uidx
  on public.membership_accounts (stripe_subscription_id)
  where stripe_subscription_id is not null;

alter table public.membership_accounts enable row level security;
alter table public.membership_webhook_events enable row level security;
