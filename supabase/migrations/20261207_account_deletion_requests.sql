-- In-app account deletion audit ledger (Apple Guideline 5.1.1(v)).
-- Does not store secrets. Service role / DB URL performs completion.

create table if not exists public.account_deletion_requests (
  id bigserial primary key,
  user_id uuid not null,
  email text,
  requested_at timestamptz not null default now(),
  completed_at timestamptz,
  status text not null default 'pending'
);

create index if not exists account_deletion_requests_user_id_idx
  on public.account_deletion_requests (user_id);

alter table public.account_deletion_requests enable row level security;
revoke all on table public.account_deletion_requests from anon, authenticated;
