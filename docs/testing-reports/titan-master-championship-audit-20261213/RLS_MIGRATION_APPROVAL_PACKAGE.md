# PRIORITY 1 — `alexis_job_queue` RLS remediation (approval required)

**Status:** Ready for owner approval. **Not applied to `public.alexis_job_queue`.**

## Production finding (reconfirmed)

| Check | Result |
| --- | --- |
| Public tables | 58 |
| RLS disabled | **`alexis_job_queue` only** |
| Zero policies | **`alexis_job_queue` only** |
| Anon readable with rows | **`alexis_job_queue` (3 rows)** |
| All other tables | RLS on; anon did not return unexpected row leaks in this audit |

Evidence: `raw/rls-full-table-anon-audit.json`

## Root cause

`lib/server/alexis/jobQueue.ts` bootstrapped the table with `create table if not exists` **without** enabling RLS. If that path created the table (or left it unlocked), clients could read via the anon key. Migration `20261207_alexis_job_queue.sql` already intended RLS + revoke, but production state does not match.

**App hardening (safe, no DB migrate):** `jobQueue.ts` SCHEMA now always `enable row level security` + `revoke all … from anon, authenticated` on enqueue connect. This does **not** replace the production migration for the existing unlocked table.

## Exact forward migration

File: `supabase/migrations/20261213_alexis_job_queue_rls_remediation.sql`

```sql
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
```

### Permissions after apply

| Actor | Access |
| --- | --- |
| `anon` | Denied (RLS policy + revoke) |
| `authenticated` | Denied (RLS policy + revoke) |
| Service role / server DB URL (BYPASSRLS / owner) | Continues for paper/heartbeat workers |

## Exact rollback

File: `supabase/migrations/20261213_alexis_job_queue_rls_remediation_rollback.sql`

```sql
begin;
drop policy if exists alexis_job_queue_no_client on public.alexis_job_queue;
drop policy if exists alexis_job_queue_no_client_access on public.alexis_job_queue;
drop policy if exists alexis_job_queue_deny_all on public.alexis_job_queue;
alter table if exists public.alexis_job_queue disable row level security;
commit;
```

**Warning:** Rollback restores the insecure state. Use only if the forward apply must be undone immediately; re-apply forward ASAP.

## Isolated test (completed — public table untouched)

Scratch schema `championship_rls_iso` on the project DB connection:

1. Created broken clone (RLS off + grants + 3 rows)
2. Applied forward SQL → RLS **true**, policies **1**, owner still sees 3 rows
3. Applied rollback → RLS **false**
4. Re-applied forward → RLS **true**
5. Dropped scratch schema

Evidence: `raw/rls-isolated-schema-test.json`  
Note: `SET ROLE anon` under a BYPASSRLS/owner session can still count rows; real client path is PostgREST anon key (already proven to read 3 rows today). Post-apply verification will use the anon key against `public.alexis_job_queue`.

## Post-apply verification checklist (after you approve)

1. Anon `select` on `alexis_job_queue` → 0 rows / RLS denial  
2. Catalog: `relrowsecurity = true`, policy present  
3. Alexis paper enqueue via server still works  
4. Live trading remains hard-off  
5. Re-run championship security critical cases

## Approval gate

Reply with explicit approval to apply **only**  
`20261213_alexis_job_queue_rls_remediation.sql`  
to production `public.alexis_job_queue`. Until then, production baseline is unchanged.
