# Regression workflow failure incident

**Investigated:** 2026-12-13T14:37Z  
**Notification:** GitHub `ci_activity` — “regression workflow run failed for chore/hivemind-decommission branch”

## Timeline vs PR #4

| When (UTC) | Event |
| --- | --- |
| 12:50–12:57 | Multiple **failures** on `chore/hivemind-decommission` while landing CI fixes |
| 12:58 | Tip `4edd9d6` regression **success** (push + PR checks) |
| **13:00:33** | **PR #4 merged** → `a189e9e` on `main` |
| 13:00:36 | `main` regression run `49112664024` **success** (all steps) |
| 14:37+ | Fresh **rerun** of `49112664024` requested for verification |

**Conclusion:** Failures occurred **before** PR #4 merge on the PR branch. They are **not** active failures on current `main`. Notifications are backlog emails for those pre-merge CheckSuite failures.

## Root causes (every failed job class)

All failed runs had a single job named **`regression`**. Failed **steps**:

1. **Install dependencies** (SHAs `6e6d9b1`, `512912d`, `fd5283c`)  
   - **Cause:** `npm ci` on GitHub’s default npm 10 rejected lockfile (missing `@x402/*@2.34.0` etc.).  
   - **Fix landed:** Pin Node **22.14** + npm **11.21.3** in `.github/workflows/certified-regression.yml` (`5d38f7c` / prior pins).

2. **Forward-only gate** (SHA `5d38f7c`)  
   - **Cause:** Remote missing tag `baseline/synexus-verified-20261211`.  
   - **Fix landed:** Push historical tag + accept `SYNEXUS-LOCKED-BASELINE-V1` in `scripts/certification/forward-only-gate.mjs` (`1cd70d0`).

3. **Preserve locks** (SHA `1cd70d0`)  
   - **Cause:** Test required gitignored `.vercel/project.json` → `ENOENT` on CI.  
   - **Fix landed:** Assert committed `docs/baseline/PRODUCTION-PROTECTION.md` (+ optional local link) in `lib/server/community/preserve.test.ts` (`4edd9d6`).

No application product regressions were found in these failures — CI/harness only.

## Corrective action status

| Item | Status |
| --- | --- |
| Workflow/app defects for the above | **Already fixed and merged via PR #4** |
| Disable checks / weaken protection | **Not done** (forbidden) |
| Revert / older code | **Not done** |
| `main` required check `regression` | Still required; force-push still blocked |
| Production health | Verified OK at investigation time |

## Verified results

- Latest `main` regression before rerun: **success** — https://github.com/SyNexusPro/SyNexus/actions/runs/49112664024  
- Production `www.synexus.pro`: home, Hera face, brand mark, companion OTA 1.15 / vc17, manifest — all **200**  
- Live trading hard-off still `true`  
- Branch protection unchanged: `regression` required, reviews=1, no force-push  

## Championship remediation follow-up

Prepared (not applied — DB migrate needs owner approval):

`supabase/migrations/20261213_alexis_job_queue_rls_remediation.sql`  
Re-enables RLS, revokes anon/authenticated, deny-all policy for authenticated.
