# Phase 2 — Alexis 24h paper report (INTERIM)

**Preserved copy:** `docs/testing-reports/final-prerelease-cert-20261216/alexis-paper-24h-preserve/`  
**Live trading:** OFF (`liveHardOff: true`)  
**Session window:** 2026-12-15T21:15:05Z → 2026-12-16T21:15:05Z (24h)  
**Snapshot used:** 2026-12-16T06:43:23Z (~9.5h elapsed; runner PID still active)  
**Status:** **INCOMPLETE** — final numbers require the scheduled end at `endsAt`. Do not treat interim PnL as the completed 24h result.

## Book

| Metric | Value |
| --- | --- |
| Starting paper book | **$1000** (≈ 17.94 SOL @ $55.74) |
| Ending balance (interim) | Not finalized — open position = 1 |
| Measured win rate (closed only) | **44.0%** (125 / 284) — target 72% |
| Daily book PnL (interim) | **~0.0036%** (0.0065 SOL) — target ≥25% — **behind floor** |
| Paper fills / simulated exits | 285 / 284 |
| Errors | **0** |
| Copy / futures | OFF / intel-only |

## Specialists (accuracy samples)

| Specialist | Accuracy |
| --- | --- |
| security | 0.90 |
| risk | 0.75 |
| liquidity | 0.70 |
| validation | 0.60 |
| technical | 0.55 |
| sentiment | 0.50 |
| whale | 0.50 |

## Notes (evidence-based)

- Desk is SOL-focused in recent journal (`So111…` fills); BTC/ETH separate breakouts are **not** in this interim SUMMARY — report as unavailable until final aggregation.
- Gross profit / fees / slippage / profit factor / max drawdown require a closed-book finalizer after `endsAt` — not invent numbers.
- Daily profitability objective (≥25% book) **not achieved** at interim snapshot.
- Recommended (from measured WR 44% vs 72% target): keep Challenger/Aegis hard; tighten Spotter→Researcher promote gates for weak regimes; do **not** raise 50% wallet law; do **not** enable live.

## Follow-up

Re-run Phase 2 finalizer after `2026-12-16T21:15:05Z` against the preserved originals + final SUMMARY.
