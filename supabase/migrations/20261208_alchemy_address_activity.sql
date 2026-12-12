-- Alchemy Address Activity webhook events + Titan watchlist (server/service-role only).

create table if not exists public.alchemy_webhook_events (
  event_id text primary key,
  webhook_id text,
  network text,
  category text,
  from_address text,
  to_address text,
  tx_hash text,
  asset text,
  value_text text,
  block_num text,
  watched_address text,
  payload jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);

create index if not exists alchemy_webhook_events_received_at_idx
  on public.alchemy_webhook_events (received_at desc);

create index if not exists alchemy_webhook_events_watched_address_idx
  on public.alchemy_webhook_events (watched_address);

create index if not exists alchemy_webhook_events_network_idx
  on public.alchemy_webhook_events (network);

create table if not exists public.alchemy_watchlist_addresses (
  network text not null,
  address text not null,
  source text not null default 'system',
  label text,
  customer_key text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (network, address)
);

create index if not exists alchemy_watchlist_addresses_source_idx
  on public.alchemy_watchlist_addresses (source);

create index if not exists alchemy_watchlist_addresses_customer_key_idx
  on public.alchemy_watchlist_addresses (customer_key);

-- Wallet isolation: customer_key stores the authenticated SyNexus user id.
-- Events are server/service-role only; members never read other members' rows via anon key.

alter table public.alchemy_webhook_events enable row level security;
alter table public.alchemy_watchlist_addresses enable row level security;

-- No client policies: only service-role / server writes (fail closed for anon/authenticated).
