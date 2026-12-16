# GitHub + Vercel deployment reconciliation

**Generated:** 2026-12-13T12:41:00Z  
**Scope:** Read-only reconciliation. No promote, rollback, history rewrite, or production overwrite performed.  
**Project:** `synexus` (`prj_RRPJ2efdLKmwvJECBAEf1Eg5Shl4`) · Team `synexuspro-projects`

---

## 1. Exact commit serving synexus.pro

| Field | Value |
| --- | --- |
| Domains | `www.synexus.pro`, `synexus.pro` (redirects to www) |
| Deployment ID | `dpl_D7QbvAp9oSqbMujPNNqnKjtTpZ8Z` |
| State | READY · **target=production** |
| Git branch | `chore/hivemind-decommission` |
| **Git SHA** | **`2183d8fe9b55799b80fef37a354a922497525126`** |
| Message | Remove embedded OTA payload from companion WebView assets. |
| Source | CLI deploy (not a Git auto-promote of a newer tip) |
| Inspector | https://vercel.com/synexuspro-projects/synexus/D7QbvAp9oSqbMujPNNqnKjtTpZ8Z |

Production is **2 commits behind** local HEAD `6e6d9b1` and **1 commit behind** remote `origin/chore/hivemind-decommission` (`5e842ec`). Both deltas are **documentation / CI only** — not product runtime.

---

## 2. Production vs newer / unmerged previews

| Deployment | SHA | Branch | State | Target | Delta vs prod |
| --- | --- | --- | --- | --- | --- |
| **PROD** `dpl_D7QbvAp9oSqbMujPNNqnKjtTpZ8Z` | `2183d8f` | chore/hivemind-decommission | READY | production | — |
| Preview `dpl_6hJXzvP2wMRGyy9TEzBy7W9qzsGm` | `5e842ec` | chore/hivemind-decommission | READY | preview | **+1 commit:** `docs/baseline/PRODUCTION-PROTECTION.md` only |
| Local unpushed | `6e6d9b1` | chore/hivemind-decommission | n/a | n/a | **+1 more:** `.github/workflows/certified-regression.yml` (+ forward-only floor tweak) |

### Features / fixes that exist only outside production

| Change | Where | Product impact if promoted |
| --- | --- | --- |
| `PRODUCTION-PROTECTION.md` | preview `5e842ec` | Docs only |
| `certified-regression.yml` (job name `regression`) | **local only** `6e6d9b1` (not on GitHub remote) | CI / branch protection; no runtime |
| Ultraviolet Plasma theme (`ui/ultraviolet-plasma`) | old ERROR preview | **Do not promote** — brand conflict with locked ultraviolet system |
| Older main tips without HiveMind/cron fix | historical ERROR | Superseded |

**No Hera / Alexis / Wire / companion runtime features are preview-only relative to production.** Approved Marin packaging, companion 1.15, PLATFORM CANON includeFiles, HiveMind decommission, and daily `hera-jobs` cron are already on `2183d8f`.

---

## 3. Approved upgrades vs production (module verification)

Verified at production tree `2183d8f`:

| Module | Expected approved state | In production? | Live check |
| --- | --- | --- | --- |
| Hera voice | Marin (`marin-sultry-mid-1`) | **Yes** | Source pin present |
| Hera Realtime packaging | `includeFiles` covers `src/lib/hera/**` + titan | **Yes** | `vercel.json` on prod SHA |
| Hera companion | versionCode **17** / **1.15-hera** | **Yes** | `update.json` + APK HTTP 200 on www |
| OTA | `/hera-companion/update.json` + APK outside SPA rewrite | **Yes** | update.json 200; APK 200 |
| Alexis | `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` | **Yes** | Source constant |
| The Wire | Five desk bots; cron `20 14 * * *` | **Yes** | bots + cron on prod SHA |
| Branding | Purple X / ultraviolet locks | **Yes** | Prior audit + live home |
| HiveMind dual-app | Decommissioned | **Yes** | since `d8b75c2` (ancestor of prod) |

Local gates on release-candidate tip `6e6d9b1` (2026-12-13): forward-only **PASS**, companion protected hashes **PASS**, regression-gate **353/353 PASS**.

---

## 4. Two failed baseline deployments (investigated)

| Deploy | Branch / SHA | Error |
| --- | --- | --- |
| `dpl_7D5vHritB9tXzrfa6T22We9LdfBx` | `baseline/SYNEXUS-LOCKED-V1` @ `430170b` | Hobby cron: `*/10 * * * *` on `/api/cron/hera-jobs` not allowed |
| `dpl_EazN2rPionTAySRJ3GRiVPAzP8Et` | `docs/baseline-lock-report` @ `ca48d2b` | Same Hobby cron limit |

**Root cause:** baseline tip still scheduled `hera-jobs` every 10 minutes.  
**Remediation already in production lineage:** `d8b75c2` changed schedule to **`40 14 * * *`** (once daily). Confirmed on prod `vercel.json`.

These failures are **historical preview validation failures**, not a production outage. Do **not** redeploy bare `430170b` / `ca48d2b` without the cron fix.

---

## 5. Authoritative Git state

| Ref | SHA | Role |
| --- | --- | --- |
| Tag `SYNEXUS-LOCKED-BASELINE-V1` | `430170b` (annotated) | Locked **floor** — ancestor of production |
| Branch `baseline/SYNEXUS-LOCKED-V1` | `430170b` | Same floor |
| **Production** | `2183d8f` | Live product tip |
| `origin/chore/hivemind-decommission` | `5e842ec` | Remote development tip (docs ahead of prod) |
| Local `chore/hivemind-decommission` | `6e6d9b1` | Local tip (CI workflow unpushed) |
| `origin/main` | `91d226c` | **Outdated** — missing baseline lock + all Hera 1.15 / HiveMind / Realtime fixes |

### Open PRs

| PR | Base ← Head | Tip | Notes |
| --- | --- | --- | --- |
| #1 | main ← baseline/SYNEXUS-LOCKED-V1 | `430170b` | Floor only; cron would fail if deployed alone |
| #2 | baseline ← docs/baseline-lock-report | `ca48d2b` | Docs; same cron fail historically |
| #3 | baseline ← chore/hivemind-decommission | `5e842ec` | Correct forward stack onto baseline |
| #4 | main ← chore/hivemind-decommission | `5e842ec` | Correct path to update **main**; mergeable |

GitHub commit status on `5e842ec`: Vercel context **failure** with description **“Canceled from the Vercel Dashboard”** (stale canceled deploy id). Actual SHA preview `dpl_6hJXzvP2wMRGyy9TEzBy7W9qzsGm` is **READY**. Treat PR Vercel red as **stale cancel**, not a build break.

**Gap:** required check named `regression` is not on the remote yet — workflow file lives only at local `6e6d9b1`. Push needs GitHub token with `workflow` scope (`gh auth refresh -s workflow`).

---

## 6. Missing changes, outdated branches, regression risks

### Missing / incomplete

1. **`main` not authoritative** — production is 6+ commits ahead of `main` on the locked baseline lineage. Merging old `main` over production would be a **severe regression**.  
2. **Unpushed CI:** `6e6d9b1` regression workflow not on GitHub → branch protection cannot see `regression`.  
3. **Preview docs not in prod:** `PRODUCTION-PROTECTION.md` (optional).  
4. **Championship security blocker (separate):** `alexis_job_queue` RLS (from master audit) — **not** fixed by this deploy tip; do not claim release-ready until remediated.  
5. **Stale PR Vercel failure** noise on #3/#4.

### Outdated / do-not-revive branches (for production)

- `ui/ultraviolet-plasma` (ERROR; cyan/UV theme — conflicts with brand lock)  
- `ui/responsive-ultraviolet` checkpoint  
- Pre-baseline payment / HiveMind dual-app tips  
- Bare `baseline/SYNEXUS-LOCKED-V1` without cron fix for Git deploys

### Regression risks if owner acts carelessly

| Action | Risk |
| --- | --- |
| Promote canceled/old ERROR deploy | Cron Hobby fail or theme regression |
| Reset `main` to old tip / force-push | Lose Hera 1.15 + Realtime packaging |
| Deploy baseline `430170b` alone | Cron ERROR again |
| Blindly assign production alias to newest preview without reading delta | Only docs today — low risk, but still needs approval |

---

## 7. Consolidated production release plan (awaiting owner approval)

**Release candidate tip:** local **`6e6d9b1`** (superset of remote `5e842ec` and production `2183d8f`).  
**Product already live:** `2183d8f`. This release is primarily **Git hygiene + CI + optional docs**, not a product hot-fix.

### Proposed sequence (no steps executed)

1. **Owner:** `gh auth refresh -s workflow` then allow push of `6e6d9b1` to `origin/chore/hivemind-decommission`.  
2. Confirm GitHub Actions publishes workflow; required check `regression` appears.  
3. Re-run / refresh Vercel preview for tip; ignore stale “Canceled” status once new READY exists.  
4. **Merge order (forward-only):**  
   - Prefer **PR #4** → `main` (brings `main` up to chore tip), **or** PR #3 onto baseline then forward — do not squash away baseline ancestry.  
   - Close or supersede #1/#2 after #4 lands (or merge #1 only as historical floor if still needed).  
5. **Production promote:** only after owner approval — promote the **same SHA** already gated (prefer `6e6d9b1` after push, or keep `2183d8f` if deferring docs/CI). Prefer CLI/`vercel promote` of a READY deployment over redeploying unrelated branches.  
6. **Do not** change env vars, Marin voice, artwork, or live-trading flags as part of this promote.  
7. **Separate follow-up PR (required for championship security):** RLS on `alexis_job_queue` — approve separately before calling production “audit-clean.”

### Pre-promote checklist (already green on `6e6d9b1` locally)

- [x] Forward-only gate  
- [x] Hera companion protected hashes (18)  
- [x] Regression gate 353/353  
- [ ] Remote workflow pushed (`workflow` scope)  
- [ ] Owner approval to assign production alias  
- [ ] Optional: RLS repair merged first or immediately after

### What this release will **not** do

- No rollback of production to baseline  
- No deletion of Git history / force-push to `main` or baseline refs  
- No promote of ultraviolet-plasma or other non-approved UI branches  
- No live trading enablement  
- No secret / env mutation

---

## 8. Bottom line

| Question | Answer |
| --- | --- |
| What serves synexus.pro? | **`2183d8f`** on `chore/hivemind-decommission` |
| Are approved Hera/Alexis/Wire/1.15 upgrades in prod? | **Yes** |
| Anything product-critical only in preview? | **No** (docs + unpushed CI only) |
| Failed baseline deploys? | Hobby cron `*/10`; **fixed** in prod lineage |
| Is `main` current? | **No** — outdated; update via PR #4 after CI push |
| Ready to auto-promote? | **No** — awaiting owner approval; push workflow first |

*End of reconciliation. No production changes made.*
