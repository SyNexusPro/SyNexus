-- Additive Alexis / Pantheon trading preferences.
-- Backward-compatible: creates tables only if missing. Does not alter membership prices or trials.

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

create index if not exists alexis_trade_audit_user_created_idx
  on public.alexis_trade_audit (user_id, created_at desc);

alter table public.alexis_customer_settings enable row level security;
alter table public.alexis_trade_audit enable row level security;

-- Members may only read/write their own rows (service role bypasses for workers).
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'alexis_customer_settings' and policyname = 'alexis_settings_own'
  ) then
    create policy alexis_settings_own on public.alexis_customer_settings
      for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'alexis_trade_audit' and policyname = 'alexis_audit_own'
  ) then
    create policy alexis_audit_own on public.alexis_trade_audit
      for select using (auth.uid() = user_id);
  end if;
end $$;

comment on table public.alexis_customer_settings is
  'Per-customer Alexis rules. Isolated by user_id. Live trading remains feature-flagged.';
