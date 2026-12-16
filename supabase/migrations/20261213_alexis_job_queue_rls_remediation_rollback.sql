-- ROLLBACK for 20261213_alexis_job_queue_rls_remediation.sql
-- OWNER APPROVAL REQUIRED. Prefer re-applying the forward migration over leaving
-- the queue readable. This rollback restores the pre-remediation insecure state
-- ONLY for emergency recovery of a failed apply (e.g. policy name collision).
--
-- WARNING: After rollback, anon/authenticated may regain access if GRANTs exist.
-- Do not leave production in this state.

begin;

drop policy if exists alexis_job_queue_no_client on public.alexis_job_queue;
drop policy if exists alexis_job_queue_no_client_access on public.alexis_job_queue;
drop policy if exists alexis_job_queue_deny_all on public.alexis_job_queue;

-- Match pre-remediation observation: RLS off (INSECURE — recovery only).
alter table if exists public.alexis_job_queue disable row level security;

commit;
