# Alexis risk-management optimization report

Generated 2026-12-16T15:49:49.102Z from `STUDY_RESULTS.json`. Paper only. Live trading hard-off. No trade or loss is excluded.

## Method (how this avoids fooling itself)

- Data: real public hourly candles (Coinbase Exchange public API), 12 assets, ~8,400 bars each (2025-12-31 to 2026-12-16).
- Split by time: **dev** first 50% (select), **validation** next 25% (confirm), **holdout** last 25% (reported once, never used to select).
- A change is adopted only if dev improves **and** validation does not get worse. Every candidate in every stage is printed in `STUDY_RESULTS.json` (stages S1-S9).
- Costs: 0.25% fee + 0.10% slippage per side (0.70% round trip). Every number below is net of those.
- Indicators use only bars before each decision (no look-ahead). Stops are checked before targets on the same bar (pessimistic).
- Net return is the mean per-asset account return with 25% of the account deployed per trade. Fees/slippage are summed over the 12 assets, as % of each starting account.

## Context you must read first

- **The holdout period was a severe bear market.** Buy-and-hold over the holdout averaged **-46.12%** across the 12 assets (dev -52.70%, validation +53.67%). A long-only spot system cannot make money by being right about direction in that window.
- **No tested configuration was net-profitable on the unseen holdout.** Risk-management changes reduced losses, drawdown and churn and raised win rate. They did not create profit.

## Holdout results (unseen data, run once)

| Config | Trades | Win rate | Net return | Max DD (mean) | Profit factor | Avg win | Avg loss | Expectancy / trade | Fees / slippage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| DESK-BUG replica (what the desk actually did: enter always, forced 1-bar exit) | 8593 | 10.7% | -73.20% | 73.28% | 0.08 | +0.61% | -0.90% | -0.735% | 598.20% / 239.40% |
| BASELINE 12% stop + 10% giveback (intended design) | 516 | 16.7% | -13.11% | 15.91% | 0.24 | +2.49% | -2.06% | -1.305% | 60.30% / 24.13% |
| Existing promoted SOL v4 candidate (as shipped) | 85 | 17.6% | -2.62% | 4.39% | 0.32 | +4.19% | -2.78% | -1.550% | 10.49% / 4.20% |
| **SELECTED** stack, cooldown 72h, no profit trail | 149 | 24.8% | -2.37% | 5.27% | 0.51 | +3.19% | -2.08% | -0.773% | 18.46% / 7.39% |
| ALT win-rate priority: stack + profit trail | 155 | 43.2% | -1.76% | 3.70% | 0.61 | +2.01% | -2.50% | -0.550% | 19.16% / 7.67% |

### Win-rate target

| Comparison | Win-rate change | 
| --- | ---: |
| SELECTED vs BASELINE 12% | 8.2 pts |
| SELECTED vs DESK-BUG replica | 14.1 pts |
| ALT vs BASELINE 12% | 26.6 pts |
| ALT vs DESK-BUG replica | 32.5 pts |

The +10-point target is met by ALT, and by SELECTED against the desk's real behaviour, but **SELECTED does not clear +10 against the intended baseline (+8.2 pts)**. ALT raises win rate by trimming winners (avg win 2.01% vs avg loss -2.50%), and it was worse than SELECTED on validation expectancy, so it is reported but **not** promoted as profit-validated.

### Cost sensitivity on the holdout (same trades, different cost model)

| Cost model | Config | Win rate | Net return | Profit factor | Max DD |
| --- | --- | ---: | ---: | ---: | ---: |
| repo cost model (fee 0.25%/side + slip 0.10%) | BASE12 | 16.7% | -13.11% | 0.24 | 15.91% |
| repo cost model (fee 0.25%/side + slip 0.10%) | FINAL | 24.8% | -2.37% | 0.51 | 5.27% |
| lower-cost venue (fee 0.10%/side + slip 0.05%) | BASE12 | 21.5% | -9.33% | 0.35 | 12.50% |
| lower-cost venue (fee 0.10%/side + slip 0.05%) | FINAL | 31.7% | -1.44% | 0.66 | 4.60% |
| very low cost (fee 0.05%/side + slip 0.02%) | BASE12 | 24.6% | -7.77% | 0.41 | 11.11% |
| very low cost (fee 0.05%/side + slip 0.02%) | FINAL | 33.3% | -0.93% | 0.76 | 4.23% |

Even at very low costs (0.07% per side) the selected stack stays net negative on the holdout. Costs are a drag, not the only cause.

## Performance by cryptocurrency (holdout)

#### SELECTED stack

| Asset | Trades | Win rate | Net return | Max DD | Profit factor | Avg win | Avg loss | Fees | Slippage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL | 12 | 16.7% | -4.85% | 5.69% | 0.13 | +1.50% | 2.28% | 1.45% | 0.58% |
| BTC | 5 | 40.0% | -0.02% | 1.71% | 0.95 | +0.73% | 0.51% | 0.63% | 0.25% |
| ETH | 10 | 30.0% | -1.35% | 2.79% | 0.53 | +1.99% | 1.62% | 1.25% | 0.50% |
| LINK | 13 | 15.4% | -5.54% | 6.84% | 0.14 | +1.79% | 2.38% | 1.58% | 0.63% |
| AVAX | 15 | 20.0% | -6.03% | 8.75% | 0.28 | +3.16% | 2.85% | 1.83% | 0.73% |
| DOGE | 14 | 28.6% | -1.28% | 4.82% | 0.72 | +3.19% | 1.77% | 1.75% | 0.70% |
| ADA | 13 | 23.1% | -1.85% | 4.85% | 0.61 | +3.85% | 1.89% | 1.62% | 0.65% |
| XRP | 9 | 33.3% | 0.14% | 3.85% | 1.07 | +3.85% | 1.81% | 1.14% | 0.45% |
| LTC | 14 | 28.6% | -1.17% | 4.83% | 0.74 | +3.29% | 1.77% | 1.74% | 0.70% |
| DOT | 17 | 23.5% | -5.50% | 8.08% | 0.32 | +2.60% | 2.52% | 2.09% | 0.84% |
| BONK | 12 | 33.3% | 3.43% | 6.40% | 1.79 | +8.06% | 2.25% | 1.55% | 0.62% |
| UNI | 15 | 20.0% | -4.47% | 4.69% | 0.14 | +1.01% | 1.77% | 1.82% | 0.73% |

#### BASELINE 12% stop + 10% giveback

| Asset | Trades | Win rate | Net return | Max DD | Profit factor | Avg win | Avg loss | Fees | Slippage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL | 37 | 13.5% | -11.01% | 12.50% | 0.16 | +1.74% | 1.72% | 4.40% | 1.76% |
| BTC | 36 | 13.9% | -7.13% | 9.44% | 0.23 | +1.73% | 1.23% | 4.36% | 1.74% |
| ETH | 41 | 9.8% | -10.50% | 11.56% | 0.19 | +2.64% | 1.48% | 4.88% | 1.95% |
| LINK | 40 | 17.5% | -14.49% | 16.34% | 0.17 | +1.88% | 2.28% | 4.64% | 1.86% |
| AVAX | 47 | 14.9% | -17.05% | 20.60% | 0.21 | +2.87% | 2.36% | 5.34% | 2.14% |
| DOGE | 46 | 19.6% | -12.59% | 15.75% | 0.25 | +2.03% | 1.94% | 5.43% | 2.17% |
| ADA | 36 | 16.7% | -11.01% | 14.07% | 0.30 | +3.31% | 2.20% | 4.32% | 1.73% |
| XRP | 43 | 16.3% | -11.80% | 15.10% | 0.27 | +2.58% | 1.89% | 5.08% | 2.03% |
| LTC | 49 | 22.4% | -10.86% | 13.80% | 0.36 | +2.36% | 1.88% | 5.80% | 2.32% |
| DOT | 43 | 20.9% | -15.72% | 18.06% | 0.21 | +2.02% | 2.53% | 4.92% | 1.97% |
| BONK | 46 | 13.0% | -13.68% | 20.45% | 0.42 | +6.90% | 2.47% | 5.41% | 2.16% |
| UNI | 52 | 19.2% | -21.45% | 23.30% | 0.11 | +1.13% | 2.56% | 5.73% | 2.29% |

#### ALT profit trail

| Asset | Trades | Win rate | Net return | Max DD | Profit factor | Avg win | Avg loss | Fees | Slippage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL | 13 | 23.1% | -5.00% | 5.58% | 0.18 | +1.52% | 2.49% | 1.58% | 0.63% |
| BTC | 5 | 80.0% | 1.64% | 0.63% | 6.87 | +1.91% | 1.11% | 0.63% | 0.25% |
| ETH | 10 | 40.0% | -0.32% | 1.34% | 0.89 | +2.44% | 1.83% | 1.25% | 0.50% |
| LINK | 14 | 50.0% | -2.07% | 5.12% | 0.63 | +2.03% | 3.20% | 1.74% | 0.69% |
| AVAX | 16 | 31.3% | -5.49% | 6.86% | 0.31 | +2.03% | 2.96% | 1.96% | 0.78% |
| DOGE | 14 | 35.7% | -2.29% | 3.51% | 0.48 | +1.69% | 1.96% | 1.72% | 0.69% |
| ADA | 13 | 61.5% | 1.54% | 1.38% | 1.64 | +1.98% | 1.94% | 1.65% | 0.66% |
| XRP | 10 | 40.0% | -1.38% | 2.47% | 0.59 | +1.99% | 2.24% | 1.24% | 0.50% |
| LTC | 15 | 46.7% | 0.26% | 3.39% | 1.07 | +2.39% | 1.95% | 1.88% | 0.75% |
| DOT | 17 | 47.1% | -3.50% | 5.06% | 0.53 | +1.97% | 3.31% | 2.11% | 0.84% |
| BONK | 13 | 46.1% | -0.52% | 3.24% | 0.87 | +2.16% | 2.13% | 1.61% | 0.64% |
| UNI | 15 | 40.0% | -4.04% | 5.88% | 0.39 | +1.74% | 2.96% | 1.81% | 0.72% |

## Exact reasons for every exit (holdout)

Every trade is in the CSVs, one row each, with the exact trigger text:

- `EXITS_baseline_BASELINE-12-stop-10-giveback.csv` — 516 trades (BASELINE 12% stop + 10% giveback)
- `EXITS_selected_SELECTED-stack-cooldown-72h-no.csv` — 149 trades (SELECTED stack (cooldown 72h, no profit trail))
- `EXITS_alt_ALT-win-rate-priority-profit-t.csv` — 155 trades (ALT win-rate priority (profit trail arm 4x cost, give back 35%))

### SELECTED stack, exits by reason
| Exit reason | Trades | Wins | Win rate | Sum of net PnL% (per-trade, after fees) |
| --- | ---: | ---: | ---: | ---: |
| trend | 147 | 35 | 23.8% | -145.42 |
| giveback | 2 | 2 | 100.0% | 30.31 |

### BASELINE, exits by reason
| Exit reason | Trades | Wins | Win rate | Sum of net PnL% (per-trade, after fees) |
| --- | ---: | ---: | ---: | ---: |
| trend | 510 | 83 | 16.3% | -690.41 |
| giveback | 4 | 3 | 75.0% | 31.34 |
| end | 1 | 0 | 0.0% | -1.78 |
| stop | 1 | 0 | 0.0% | -12.44 |

### ALT, exits by reason
| Exit reason | Trades | Wins | Win rate | Sum of net PnL% (per-trade, after fees) |
| --- | ---: | ---: | ---: | ---: |
| trend | 89 | 2 | 2.2% | -206.37 |
| profit_trail | 65 | 65 | 100.0% | 133.52 |
| stop | 1 | 0 | 0.0% | -12.44 |

## Stage-by-stage answers to your ten items

See `STUDY_RESULTS.json` stages S1-S9 for every candidate (dev and validation).

1. **Premature closures.** Root cause identified before any change: the spotter's neutral line "Recent mint activity signatures=N. This is activity, not a named whale identity." matched the desk's `/whale|concentration/i` check, so `suspiciousWhale` was true every cycle and every open position was exited on the next cycle at about +/-0.1%. Reproduced live with `scripts/alexis-exit-diagnostic.mjs` (SOL, 5 rounds: the only exit reason that fired was "Suspicious whale activity", price moves were -0.09% to +0.09%, liquidity ratio ~1.00). Fixed with `isSuspiciousWhaleSignal` plus a unit test.
2. **Stops 1% / 2% / 3% vs 12%.** Tighter fixed stops did not help. At the baseline: 1% stop win rate fell to 13.0% dev / 13.8% validation (vs 20.7% / 21.8% at 12%) and expectancy worsened; 2% and 3% were roughly neutral. Inside the final stack, 1% stop was worse on validation (PF 1.00 vs 2.00); 2% and 3% were within noise of 12%. **12% retained.**
3. **Peak giveback and trailing protection.** The desk's giveback (10% from peak, only while in profit) can only fire after a peak of about +11% over entry, so it almost never fires; verified in the engine (5 of 1,030 exits on dev). A fee-aware profit trail that arms only after peak gain >= 2/3/4 x round-trip cost raised win rate substantially (up to ~54% validation) but cut average win to about 1% against an average loss of about 2.4%, so expectancy and profit factor got worse. **Not adopted as the default; kept as ALT.**
4. **Volatility-adjusted stops per asset.** Tested 1 / 1.5 / 2 / 3 x ATR with clamps. Tighter ATR stops lost more often; 3x ATR matched the fixed 12% within noise. **Implemented in the engine (`volStopAtrMult`), not adopted** because it did not beat the fixed stop on validation.
5. **Expected return must exceed round-trip cost.** Adopted: expected move (3 x ATR%) must be at least 3 x the 0.70% round-trip cost. Cut trades 18% on dev and raised validation profit factor from 0.90 to 1.02. Live in the guard.
6. **Regime classification.** The legacy classifier almost never reports "volatile" on hourly majors (absolute 2.8% ATR floor). A per-asset volatility-relative classifier (v2) was built and tested. It did not improve validated results as a gate, so the **legacy gate is kept for entries**; v2 is used to **label** regimes. Previously every desk fill was hard-coded "bullish", which made the learner's regime gates impossible to learn. That label bug is fixed behind the guard.
7. **Specialist weighting from verified performance.** "Verified" weighting (accuracy = measured lift of a specialist's approvals over the overall win rate, neutral 0.5 until 30 samples) is now implemented and wired. **It makes identical entry decisions to the assumed priors in the backtest** (same trades, same win rate) because the consensus votes are derived from the same candle features that already gate entries, so consensus adds no independent information there. The desk's displayed "specialist accuracy" numbers (0.55 / 0.5 / 0.5 / 0.9 / 0.7 / 0.75 / 0.6) are assumed priors, not measurements, until real closed trades accumulate.
8. **Repeated buying and selling.** Entry cooldown after any exit (72 bars adopted by the dev+validation rule; it scored better than 24 bars on dev but cut trade count about 28%). Stops, giveback, trend exits, security and liquidity exits and the capital ceiling are **never** delayed (unit-tested).
9. **Backtest + new 24-hour paper evaluation.** Backtest done (above). The 24-hour evaluation is a separate run (see the run folder). With a 72-hour cooldown the desk makes very few trades per day, so a 24-hour run **cannot** statistically confirm a win-rate gain. It is an operational check of the guard, ledger and exits.
10. **+10-point win-rate target.** See table above. Prioritizing profitability, profit factor and drawdown: profit factor went from 0.24 to 0.51, mean drawdown from 15.91% to 5.27%, net return from -13.11% to -2.37%. All better than baseline, none positive.

## Promotion status

- **Promoted (always on):** the false-whale exit fix, and exit-trigger text recorded on every exit. These are correctness fixes.
- **Candidate, flag-gated (`ALEXIS_RISK_GUARD=1`), paper only:** entry gate, trend exit, anti-churn cooldown, after-fee win accounting, regime labels, exit ledger.
- **Not promoted:** any claim that this is profitable. It was not on the unseen holdout. Do not promote profit-based settings until a run beats cost on unseen data.

## Limits

- One 12-asset, 1-year sample dominated by a bear leg; holdout trade count (149 selected) gives roughly +/-7 points of win-rate uncertainty.
- Hourly candles from a single public venue; the desk's real 2-minute SOL/BONK DEX marks are not the same series.
- Dev/validation selection used many candidates; some adopted settings may be tuned to the sample. That is why the holdout was run once and reported unchanged.
