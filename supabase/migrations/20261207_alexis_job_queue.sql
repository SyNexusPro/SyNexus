-- Alexis durable job queue (paper/heartbeat/recon only — never auto live trades).

create table if not exists public.alexis_job_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete set null,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists alexis_job_queue_status_idx
  on public.alexis_job_queue (status, created_at);

alter table public.alexis_job_queue enable row level security;
revoke all on table public.alexis_job_queue from anon, authenticated;
