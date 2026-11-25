-- Remove Paddle identifiers from the membership ledger.
drop index if exists public.membership_accounts_paddle_customer_id_idx;

alter table public.membership_accounts
  drop column if exists paddle_customer_id;

alter table public.membership_accounts
  drop column if exists paddle_subscription_id;
