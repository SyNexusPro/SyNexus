-- Additive intelligence journal. Apply only with owner approval.
-- Append-only: no update or delete policies are granted to agent roles.
-- This migration is not applied by the upgrade itself.

create table if not exists public.alexis_intelligence_journal (
  id text primary key,
  created_at timestamptz not null default now(),
  kind text not null,
  decision_id text,
  simulated boolean not null default true,
  payload jsonb not null,
  previous_hash text not null,
  entry_hash text not null
);

alter table public.alexis_intelligence_journal enable row level security;

revoke update, delete on public.alexis_intelligence_journal from public, anon, authenticated;

create table if not exists public.alexis_trade_tickets (
  decision_id text not null,
  revision integer not null,
  state text not null,
  policy_version text not null,
  chain text not null,
  mint text not null,
  ticket jsonb not null,
  created_at timestamptz not null default now(),
  primary key (decision_id, revision)
);

alter table public.alexis_trade_tickets enable row level security;

create table if not exists public.alexis_capital_reservations (
  decision_id text primary key,
  user_id text not null,
  amount_sol numeric not null,
  created_at timestamptz not null default now()
);

alter table public.alexis_capital_reservations enable row level security;
