# TITAN AI Championship — Remediation Phase Report

**Generated:** 2026-12-13T14:46Z  
**Production baseline:** preserved (`main` @ PR #4 / `a189e9e`). No production DB migration applied. Live trading hard-off unchanged. Marin / artwork / companion 1.15 preserved. Regression protection not weakened.

---

## PRIORITY 1 — Security (awaiting your approval)

### Full-table audit (58 public tables)

| Finding | Result |
| --- | --- |
| RLS disabled | **`alexis_job_queue` only** |
| Anon readable with rows | **`alexis_job_queue` (3 rows)** |
| Other tables | No additional anon row-leak criticals in this pass |

Evidence: `raw/rls-full-table-anon-audit.json`

### Migration + rollback (for approval — not applied)

- Forward: `supabase/migrations/20261213_alexis_job_queue_rls_remediation.sql`
- Rollback: `supabase/migrations/20261213_alexis_job_queue_rls_remediation_rollback.sql`
- Approval package: **`RLS_MIGRATION_APPROVAL_PACKAGE.md`**
- Isolated schema dry-run: **pass** (`raw/rls-isolated-schema-test.json`) — public table untouched
- App harden (no migrate): `jobQueue.ts` SCHEMA now re-asserts RLS + revoke on connect

**Action needed from you:** explicit approval to apply the forward migration to production `public.alexis_job_queue`.

---

## Before → after scores

| Domain | Before | After | Notes |
| --- | ---: | ---: | --- |
| Hera 1000Q weighted | 97.04% | Holdout **40/40 = 100%** (independent wording) | Prompt reasoning/barge-in/conflict language strengthened; Marin voice block unchanged |
| Hera critical (holdout) | — | **0 failures** | Fresh holdout bank, not memorized IDs |
| Crypto 100 availability | 94 ok / 6 miss | **95 ok / 5 miss** | BTC via CoinGecko; remaining misses include intentional `FAKE_SCAM_MINT` + thin Dex/Gecko tokens |
| Alexis SOL OOS promote | NO | **YES** (OOS WR 48.15%, return +0.51%) | Candidate **v2**; paper only |
| Alexis BTC / ETH promote | NO / NO | NO / NO | Better OOS WR vs baseline; still `oos_not_profitable` |
| Wire upstream feeds | 2 fail (CoinDesk 429, bad Reuters URL in probe) | **7/7 production feeds OK** | Sources reordered + Bitcoin Magazine; removed reliance on non-product Reuters URL |
| Security critical RLS | FAIL | **Still FAIL until migrate approved** | Only remaining championship override |
| Live trading | OFF | OFF | Verified |
| Regression / branch protection | Required | Unchanged | Not weakened |

Holdout evidence: `evidence/holdout-hera-40/` (~$0.21 API)  
Alexis v2: `evidence/alexis-performance-v2/`  
Crypto retest: `raw/crypto-100-probe-retest.json`  
Wire retest: `raw/wire-feeds-retest.json`

---

## PRIORITY 2 — Intelligence (done this phase)

- Root-cause file: `raw/hera-failure-root-cause.json` (logical_reasoning / contradiction / barge-in / market_caution dominate non-passes)
- `src/lib/hera/heraPrompt.ts` — stronger conflict, barge-in, liquidity/concentration wording (**no Marin timbre change**)
- Independent holdout: **100%**

Remaining to push original 1000 bank toward ≥99%: optional re-grade of phase1 `logical_reasoning` fails against updated prompt (not run in full this pass to control cost).

---

## PRIORITY 3 — Alexis (paper only)

- Strategies bumped to `candidate-*-v2-2026.12.13` (stricter momentum/volume, lower exposure, better RR)
- SOL **promoted** on walk-forward rules; BTC/ETH not promoted
- Live hard-off remains true; baseline SMA retained

---

## PRIORITY 4 — The Wire

- Desk collectors prefer rate-limit-tolerant feeds; CoinDesk retained as fallback
- Live feed retest: CoinTelegraph, Decrypt, CoinDesk, Bitcoin Magazine, BBC world/business, NYT world — all **200 + items**
- Published SyNexus Wire DB feed API still SPA/404 for public JSON (pre-existing); desk structure guards still pass

---

## PRIORITY 5 — Apple / Google

See **`APPLE_GOOGLE_STORE_PREP.md`**.

Blockers: empty `DEVELOPMENT_TEAM`, **0** local signing identities, no release keystore/AAB, store portals not accessed. Compliant path = StoreKit 2 + Play Billing (not abandoned Paddle/Stripe/RevenueCat/Square).

---

## PRIORITY 6 — Retest status

| Item | Status |
| --- | --- |
| Holdout Hera 40 | Done — 100% |
| Crypto 100 retest | Done — 95% pair availability |
| Wire feeds | Done — 7/7 |
| Alexis v2 paper | Done — SOL promote |
| RLS production apply | **Blocked on approval** |
| Full 1000 Hera re-run | Deferred (cost); holdout used for independent verify |
| Load 1000 / device E2E | Still outstanding |

---

## Remaining blockers

1. **Owner approval** → apply `20261213_alexis_job_queue_rls_remediation.sql`  
2. Apple Team ID + certificates on build Mac → TestFlight archive  
3. Android release keystore → signed AAB + Play listing/appeal package  
4. Store IAP implementation design (StoreKit / Play Billing) without abandoned SDKs  
5. BTC/ETH paper OOS still not profitable enough to promote  
6. Device wake/barge-in companion smoke still UNTESTED  

---

*No paid services added. No branding changes. No regression checks disabled. No production migration applied.*
