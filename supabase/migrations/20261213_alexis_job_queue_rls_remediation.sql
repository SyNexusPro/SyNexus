-- TITAN championship remediation: secure public.alexis_job_queue
-- OWNER APPROVAL REQUIRED before production apply.
--
-- Observed production defect: RLS disabled, zero policies, anon SELECT returned rows.
-- Root cause likely: table bootstrapped via lib/server/alexis/jobQueue.ts SCHEMA
-- (create table if not exists without RLS) and/or 20261207 migration not applied.
--
-- Intent:
--   1) Enable RLS (deny-by-default)
--   2) Revoke all client grants from anon + authenticated
--   3) Explicit deny policies for anon + authenticated
-- Service role / table owner (server workers using SUPABASE_DB_URL) bypass RLS.

begin;

alter table if exists public.alexis_job_queue enable row level security;

revoke all on table public.alexis_job_queue from anon, authenticated;

drop policy if exists alexis_job_queue_deny_all on public.alexis_job_queue;
drop policy if exists alexis_job_queue_no_client_access on public.alexis_job_queue;
drop policy if exists alexis_job_queue_no_client on public.alexis_job_queue;

create policy alexis_job_queue_no_client
  on public.alexis_job_queue
  for all
  to anon, authenticated
  using (false)
  with check (false);

commit;
