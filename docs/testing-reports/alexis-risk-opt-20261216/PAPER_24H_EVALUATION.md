# Alexis paper evaluation · 2026-12-17T17:48:51.439Z

**Original comparison: inconclusive.** The control stopped updating after cycle 152 with 1 unresolved position(s). No complete matched 24-hour comparison is possible. No settings promoted.

Only priced closes count. Net profit and realized drawdown use each trade's SOL size, not a sum of percentage returns. Costs are modeled at 0.50% fees plus 0.20% slippage round-trip. No unrealized marks are included.

## Original guarded desk

**Window ended** · 720 cycles, 0 fills, 1440 skips, 0 open at last update, 0 recorded exits, 0 recorded errors.

Start 2026-12-16T15:54:40.469Z · last cycle 2026-12-17T15:52:49.263Z · scheduled end 2026-12-17T15:54:40.469Z.

Opening book 18.619 SOL. Live hard-off: confirmed.

No recorded exits. Closed-trade metrics and round-trip costs are unavailable.

## Original control

**Interrupted or stale** · 152 cycles, 1 fills, 303 skips, 1 open at last update, 0 recorded exits, 0 recorded errors.

Start 2026-12-16T15:54:40.469Z · last cycle 2026-12-16T20:56:47.492Z · scheduled end 2026-12-17T15:54:40.469Z.

Opening book 18.619 SOL. Live hard-off: confirmed.

No recorded exits. Closed-trade metrics and round-trip costs are unavailable.

## Separate follow-up: 5% net activation, 60% retention

8% stop. A +25% peak sets a +15% net trigger, not a guaranteed sale. Earlier safety exits still apply. This book started later and is not a matched control.

**In progress** · 428 cycles, 3 fills, 853 skips, 1 open at last update, 0 recorded exits, 0 recorded errors.

Start 2026-12-17T03:32:10.485Z · last cycle 2026-12-17T17:47:49.344Z · scheduled end 2026-12-18T03:32:10.485Z.

Opening book 18.103 SOL. Live hard-off: confirmed.

No recorded exits. Closed-trade metrics and round-trip costs are unavailable.

## Completed historical replay · separate from forward trading

Previously inspected hourly Coinbase sample. Same entries, original exits unless the 5/60 trail triggers earlier. Next open, per-side costs, no reinvestment until the next original entry. Not a fresh test of the 8% stop. Drawdown uses hourly closed equity only. Coinbase, September–December 2026. $1000 split equally across 12 assets; each entry uses 25% of its asset's balance. Original 12% research stop, 0.25% fees and 0.10% slippage per side. The forward desk uses a flat 0.70-point round-trip estimate.

The trail changed 20 exits. Win rate moved from 24.83% to 26.17% (1.34 percentage points vs +10 requested). Net results remained negative. No evidence of profitability or independent validation.

| Historical setting | Wins / closes | Net USD | Realized max drawdown | Profit factor | Average win / loss USD | Fees USD |
|---|---:|---:|---:|---:|---:|---:|
| Original | 37 / 149 | -23.74 | 3.72% | 0.509 | 0.66 / -0.43 | 15.38 |
| With net trail | 39 / 149 | -23.25 | 3.35% | 0.518 | 0.64 / -0.44 | 15.36 |

### Adjusted replay by asset

| Asset | Wins / closes | Net USD | Changed exits |
|---|---:|---:|---:|
| SOL | 2 / 12 | -3.69 | 1 |
| BTC | 2 / 5 | -0.01 | 0 |
| ETH | 3 / 10 | -0.53 | 1 |
| LINK | 2 / 13 | -4.26 | 2 |
| AVAX | 3 / 15 | -5.04 | 2 |
| DOGE | 4 / 14 | -0.72 | 1 |
| ADA | 3 / 13 | -1.58 | 1 |
| XRP | 4 / 9 | -0.35 | 2 |
| LTC | 4 / 14 | -0.46 | 1 |
| DOT | 4 / 17 | -3.84 | 4 |
| BONK | 5 / 12 | 0.96 | 5 |
| UNI | 3 / 15 | -3.72 | 0 |

[Every original and adjusted exit, including all losses and trigger text](NET_TRAIL_REPLAY.json). [Rolling forward results](paper-24h-net-trail/STATUS.md).
