-- Additive tables required by token reports, tracked markets, and Alexis persistence.
-- Creates objects only when missing. Does not drop, overwrite, or reset existing tables or rows.

create table if not exists public.token_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_symbol text not null,
  token_name text,
  token_address text,
  reason text not null,
  details text,
  created_at timestamptz not null default now()
);

create table if not exists public.tracked_tokens (
  id uuid primary key default gen_random_uuid(),
  token_symbol text not null,
  token_name text not null,
  token_address text,
  chain text not null default 'solana',
  price numeric,
  volume_24h numeric,
  liquidity numeric,
  market_cap numeric,
  guardian_score integer check (guardian_score between 0 and 100),
  guardian_status text check (guardian_status in ('SAFE', 'WARNING', 'DANGER')),
  updated_at timestamptz not null default now(),
  unique (token_symbol, chain)
);

create table if not exists public.alexis_customer_settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  customer_rules jsonb not null default '{}'::jsonb,
  setup_step integer not null default 1 check (setup_step between 1 and 7),
  trading_authorized boolean not null default false,
  emergency_stop boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.alexis_trade_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  payload jsonb not null,
  kind text not null check (kind in ('paper', 'skipped', 'pending_approval', 'blocked_live', 'event')),
  created_at timestamptz not null default now()
);

create index if not exists idx_token_reports_user_id_created_at
  on public.token_reports (user_id, created_at desc);

create index if not exists idx_tracked_tokens_updated_at
  on public.tracked_tokens (updated_at desc);

create index if not exists alexis_trade_audit_user_created_idx
  on public.alexis_trade_audit (user_id, created_at desc);

alter table public.token_reports enable row level security;
alter table public.tracked_tokens enable row level security;
alter table public.alexis_customer_settings enable row level security;
alter table public.alexis_trade_audit enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'token_reports' and policyname = 'token_reports_insert_own'
  ) then
    create policy token_reports_insert_own
      on public.token_reports for insert
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'token_reports' and policyname = 'token_reports_select_own'
  ) then
    create policy token_reports_select_own
      on public.token_reports for select
      using (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'tracked_tokens' and policyname = 'tracked_tokens_select_signed_in'
  ) then
    create policy tracked_tokens_select_signed_in
      on public.tracked_tokens for select
      using (auth.uid() is not null);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'tracked_tokens' and policyname = 'tracked_tokens_insert_signed_in'
  ) then
    create policy tracked_tokens_insert_signed_in
      on public.tracked_tokens for insert
      with check (auth.uid() is not null);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'tracked_tokens' and policyname = 'tracked_tokens_update_signed_in'
  ) then
    create policy tracked_tokens_update_signed_in
      on public.tracked_tokens for update
      using (auth.uid() is not null)
      with check (auth.uid() is not null);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'alexis_customer_settings' and policyname = 'alexis_settings_own'
  ) then
    create policy alexis_settings_own
      on public.alexis_customer_settings
      for all
      using (auth.uid() = user_id)
      with check (auth.uid() = user_id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'alexis_trade_audit' and policyname = 'alexis_audit_own'
  ) then
    create policy alexis_audit_own
      on public.alexis_trade_audit
      for select
      using (auth.uid() = user_id);
  end if;
end $$;

grant select, insert on public.token_reports to authenticated;
grant select, insert, update on public.tracked_tokens to authenticated;
grant select, insert, update, delete on public.alexis_customer_settings to authenticated;
grant select on public.alexis_trade_audit to authenticated;

grant select, insert, update, delete on public.token_reports to service_role;
grant select, insert, update, delete on public.tracked_tokens to service_role;
grant select, insert, update, delete on public.alexis_customer_settings to service_role;
grant select, insert, update, delete on public.alexis_trade_audit to service_role;

comment on table public.token_reports is 'User-submitted token reports from Pulse / token cards.';
comment on table public.tracked_tokens is 'Shared registry of tracked markets; upserted by signed-in users.';
comment on table public.alexis_customer_settings is
  'Per-customer Alexis rules. Isolated by user_id. Live trading remains feature-flagged.';

notify pgrst, 'reload schema';
