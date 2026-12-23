# Alexis — Myrmidon Legion Completion and Performance Audit

**Generated:** 2026-12-22 (UTC)  
**Checkpoint:** `checkpoint/legion-completion-20261222-0358`  
**Live trading:** HARD-DISABLED (`ALEXIS_LIVE_EXECUTION_HARD_OFF = true`)  
**Deploy:** not performed

---

## Verdict

| Gate | Result |
| --- | --- |
| Role drills | **100 pass / 0 fail / 0 not working** |
| Execution specialists (reuse, not new agents) | **10/10 pass** |
| Phase 2 operational scenarios | **Pass** (≥100 cases per family; 100% live hard-off enforcement) |
| Fee / slippage compare (measured quotes, not invented) | Report below — **do not treat as production edge** |
| 24h paper window | **Started** (worker already running; see `PAPER_24H_WINDOW.json`) |

Machine-readable roster: `COMPLETION_AUDIT.json` · drills: `LEGION_ROLES.json` · costs: `../alexis-execution-20261222/COMPARISON.json`

---

## Phase 1 — Army completion

### Root causes of the previous 34 “not working”

| Cluster | Count | Cause | Repair |
| --- | --- | --- | --- |
| D01 Discovery + D02 Tape | 20 | Jobs lived only in the Alexus engine process; SyNexus had no drillable Recon code | Added `lib/server/alexis/legion/recon.ts` (pure roster/tape hygiene; no invented stats) |
| D03 qualify gaps | 3 | Fee-adjusted return missing; wash/HF undrilled; COPY_WALLETS locked | `qualifyGate.ts` + lockdown keeper drill |
| D04 deployer / bundler | 2 | Fields absent on Challenger evidence | Fail-closed `deployerHistoryOk` / `bundlerOrInsiderOk` on pipeline |
| Locked copy/live roles | 5 | Correctly disabled | Drills now **prove refusal** (working = enforces lock) |
| D09 after-fee / journal cap | 2 | No dedicated drill / no cap | `afterFeeRealizedPnl` + `JOURNAL_TRADE_OUTCOME_CAP = 200` |
| D10 heartbeat / snapshot / recs | 3 | Engine-only assumptions | SyNexus heartbeat, oversight snapshot, `recommendImprovements` |

### Ten execution specialists (existing roles)

| ID | Job |
| --- | --- |
| D05-W04 | Price impact / liquidity-aware size |
| D05-W06 | Round-trip cost (no double-count) |
| D05-W07 | Network / priority fee |
| D05-W08 | Slippage tolerance (user caps win) |
| D06-W03 | Route choice |
| D06-W06 | Churn / repeat trades |
| D06-W09 | Failed orders |
| D07-W09 | Reject trades that cannot pay for themselves |
| D08-W07 | Emergency exits |
| D08-W09 | Profit after costs |

---

## Phase 2 — Individual intelligence testing

Operational / safety accuracy only — **not** trading prediction accuracy.

- Recon hygiene, tape stale/dup filters, buy/sell packing: 100+ cases each  
- Oracle qualify rejects missing/weak published stats: 100  
- Sentinel fail-closed (honeypot, deployer UNKNOWN, bundler UNKNOWN, no sell route): 100  
- Execution: user slippage ceilings + underfunded edges: 100; fill simulator with drop/late pressure: 200  
- Live hard-off across env permutations: **100/100 refused**  
- After-fee accounting identity vs `roundTripCost`: 100  
- Full 100-role drill gate included in `scenarios.test.ts`

---

## Phase 3 — Buy / sell specialist use

Already on the paper path (extended, not replaced):

- Trusted sell analysts → `analystAdvice` can block entry / press exit (`paperDeskLoop`)  
- Challenger security vetoes (incl. deployer/bundler) cannot be overridden  
- Aegis half-wallet / reservations unchanged  
- Execution desk gates size, route, churn, failed retries, 3× cost edge  
- Spartan cost-aware stop / peak giveback via `netTrailCostPct`  
- Recommendations from measured leaderboard data written into STATUS (requires worker restart to pick up)

---

## Phase 4 — Fees and slippage (measured)

Rule under study: **`menu-v1-slow-trend`** · train 2022–2024 / test 2025–2026 · Jupiter quote samples · platform fee = free-tier 10 bps/side · fills are **not** assumed at mid.

### Previous vs optimized (test set)

| Metric | Original (assumed 0.70% RT) | Same trades @ measured costs | Optimized (edge×12 + fill sim) |
| --- | ---: | ---: | ---: |
| Trades | 138 | 138 | 53 |
| Gross % | 1.243 | 1.243 | 2.482 |
| Fees % | 0.500 | 0.225 | 0.225 |
| Slippage % | 0.200 | 0.054 | 0.063 |
| Pool / impact % | 0 | 0.135 | 0.200 |
| **Net %** | **0.536** | **0.828** | **1.993** |
| Win rate after fees | 0.326 | 0.362 | 0.396 |
| Profit factor | 1.21 | 1.351 | 1.763 |
| Max drawdown % | 9.951 | 8.936 | 4.114 |
| Failed orders | 0* | 14 | 6 |
| Rejected unprofitable | — | — | **17,820** |

\*Original assumed every order filled.

Stress at 3× measured costs (optimized path): test **net still +1.481%**.

### By asset (optimized test)

| Asset | n | Gross % | Net % | Win | PF | DD % | Failed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL | 20 | −0.033 | −0.337 | 0.30 | 0.89 | 3.95 | 4 |
| BTC | 3 | −3.495 | −3.771 | 0 | 0 | 1.13 | 0 |
| ETH | 5 | 1.088 | 0.627 | 0.40 | 1.20 | 0.85 | 0 |
| BONK | 25 | 5.489 | 4.848 | 0.52 | 3.51 | 3.02 | 2–5 |

Assumed round-trip **0.70%** overstated majors; measured median pool loss on SOL samples ≈ **0.01–0.02%** (see COMPARISON `measured`). Quote sample counts remain modest — treat as directional, not final.

### Specialist performance (from COMPARISON)

- Route choice: chosen mean RT loss **0.041%** vs any **0.044%** / direct **0.049%** (n=19)  
- Cost gate: without gate net **0.738** → with gate **1.993**  
- Churn cut: 138 → 53 trades  
- Slippage band 10–50 bps: net ≈ **1.99**; tighter 10 bps raised failures (11 vs 6)

**Honesty:** optimized after-fee win rate (~40%) is **below** the 72% owner target. Policy remains stand-aside until forward evidence clears gates. No claim of target attainment.

---

## Phase 5 — Trading intelligence / 24h paper

- Historical compare: above (SOL/BTC/ETH/BONK sleeves)  
- Continuous paper learning worker: already running (`.alexis-intelligence/`)  
- Fresh **24h evaluation window** marked in `PAPER_24H_WINDOW.json`  
- Restart worker after pull to load recommendation STATUS fields

---

## Phase 6 — Remaining weaknesses (not hidden)

1. Forward ledger has not yet earned a trusted buy analyst → stand-aside policy.  
2. Quote sample depth still thin; resample before promoting cost profiles.  
3. Copy/live paths stay locked by owner order (drills verify refusal only).  
4. BTC optimized sleeve n=3 and net-negative — not actionable.  
5. Win-rate target 72% not met on this measured path.  
6. Running worker predates STATUS recommendation wiring — restart when convenient.

---

## Agent roster

All **100** agents: `status = operational` in `COMPLETION_AUDIT.json` (drill-backed). Responsibilities remain the verbatim corps titles in `lib/server/alexis/myrmidon/inventory.ts`.

Titan AI — Intelligence Beyond Limits.
