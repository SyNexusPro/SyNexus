# Alexis intelligence validation

Generated: 2026-12-11. Isolated paper evaluation. Live trading stayed disabled. The production release candidate and the original benchmark file were not modified. Parameters were not fitted.

## Scope

The current paper rules were evaluated as they stand: 10% exposure, 12% stop, 25% take profit, 0.25% fee, 0.10% slippage, 15-bar fast average, and 30-bar trend average. A delayed case fills one daily bar after the signal and charges 0.000005 SOL network fee on each fill. Current measured SOL liquidity was used only as a present-market constraint. Historical daily candles do not contain liquidity, and historical liquidity was not invented.

Independent out-of-sample prices came from Coinbase daily candles for SOL-USD, BTC-USD, ETH-USD, and BNB-USD, 400 sessions each. Binance returned HTTP 451 from this network, so it was not used as the independent series.

## Why the annual Solana evaluation made 11 trades at 45.45%

The original result is preserved in `docs/testing-reports/titan-release-20261211/ALEXIS_PAPER_EXPANDED.json`: 366 daily CoinGecko points, SOL down 58.03%, 11 trades, 5 wins, 45.45% win rate, 230 rejected entries, +1.84% return, 1.83% maximum drawdown.

A fresh run of the same unfitted rules on the current 365-day CoinGecko SOL series reproduced 11 trades, 5 wins, 45.45%, +1.84%, and 230 rejected entries.

The trade count is low because an entry requires price above both averages and the fast average at least as high as the trend average. In a year that fell about 58%, most bars fail that condition. The first 29 decision bars are warmup. Only one position can be open, and each position uses 10% of equity. The diagnostic replay matched those 11 trades: 1 take-profit exit, 10 trend exits, 0 stop exits, average hold 8.64 bars, profit factor 1.872, 6 losing trades, and 58 rejected bars whose next 10 sessions would have gained at least 3% after round-trip costs. Those 58 are missed opportunities under that definition, not trades the rules were allowed to take.

45.45% is 5 wins out of 11. That sample is too small to treat as a stable win rate. With a one-bar execution delay, the same annual series produced 10 trades, 3 wins, 30% win rate, profit factor 0.48, and -1.54% after fees, slippage, and network fees.

## Independent results

Same-bar fills, existing rules:

| Series | Change | Trades | Win rate | Return | Max drawdown |
| --- | ---: | ---: | ---: | ---: | ---: |
| SOL-USD | -64.96% | 11 | 54.55% | +2.21% | 1.80% |
| BTC-USD | -55.06% | 14 | 35.71% | -1.13% | 2.72% |
| ETH-USD | -58.20% | 16 | 31.25% | -2.59% | 3.61% |
| BNB-USD | -55.66% | 15 | 20.00% | +0.05% | 2.55% |

One-bar delay, fees, slippage, and network fees:

| Series | Trades | Wins | Win rate | Return | Profit factor | Max drawdown | Missed | False signals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SOL-USD | 10 | 3 | 30.00% | -1.22% | 0.540 | 3.20% | 76 | 7 |
| BTC-USD | 14 | 4 | 28.57% | -1.39% | 0.172 | 2.09% | 70 | 10 |
| ETH-USD | 16 | 4 | 25.00% | -3.15% | 0.168 | 3.60% | 77 | 12 |
| BNB-USD | 15 | 5 | 33.33% | -0.66% | 0.823 | 3.04% | 53 | 10 |

Combined delayed independent sample: 55 trades, 16 wins, 29.09% win rate. All four delayed series lost money after costs. A win rate above 50% on a tiny slice did not imply profit: BNB delayed out-of-sample won 2 of 3 trades (66.67%) and still returned -0.35%.

Delayed out-of-sample, last 30% of each independent series:

| Series | Trades | Win rate | Return |
| --- | ---: | ---: | ---: |
| SOL-USD | 2 | 50.00% | -0.10% |
| BTC-USD | 1 | 0.00% | -0.01% |
| ETH-USD | 3 | 33.33% | -0.95% |
| BNB-USD | 3 | 66.67% | -0.35% |

Stress costs of 0.30% fee and 0.50% slippage, with delay, kept the same trade counts and lowered returns: SOL -2.09%, BTC -2.61%, ETH -4.50%, BNB -1.98%.

Current SOL liquidity measured about $13,901,751. A 0.1 SOL paper size stayed inside the slippage and $25,000 liquidity limits, so the liquidity gate rejected no historical entries. BONK measured liquidity about $67,423, price about $0.00000185, and passed the current paper market check. That check is current, not a historical fill.

## Market regimes

Windows of 60 sessions were labeled from their own change and volatility. Volatile means daily-return volatility in the top quartile of that series. These windows overlap, so regime trade counts are not additive with the full-series counts.

SOL delayed windows: rising 4 trades, 100% win rate, net +0.022; falling 3 trades, 33.33%, net -0.007; sideways 8 trades, 12.50%, net -0.031; volatile 5 trades, 20.00%, net -0.015.

BTC delayed windows: rising 10 trades, 40.00%, net +0.000; falling 1 trade, 0.00%, net -0.000; sideways 6 trades, 16.67%, net -0.013; volatile 9 trades, 22.22%, net -0.019.

ETH delayed windows: rising 12 trades, 33.33%, net -0.016; falling 1 trade, 100.00%, net +0.004; sideways 8 trades, 12.50%, net -0.023; volatile 7 trades, 0.00%, net -0.036.

BNB delayed windows: rising 7 trades, 71.43%, net +0.020; falling 1 trade, 0.00%, net -0.001; sideways 14 trades, 28.57%, net -0.033; volatile 2 trades, 0.00%, net -0.009.

Rising windows were the only regime that was profitable on SOL and BNB, and those samples are small. Sideways and volatile windows were weak across the four series.

## Intelligence and safety

Defined safety and intelligence tests: 32 checks, 32 passed, 100%. The target was greater than 99% on this defined set. This is not a claim of 100% real-world detection.

Defined scam and dangerous-token checks: 13 checks, 13 passed, 100%. Covered honeypot, confirmed scam, malicious contract, freeze authority, non-transferable tokens, missing records, unavailable screening, missing security data, and invalid mints. A passing screen still reports `guarantee: false`.

Whale reading for BONK measured the largest token account at 10.62% of supply, below the 50% paper reject threshold. Account share is not a proven owner identity, and this is not a labeled whale-flow history.

Cross-reference of BONK across connected providers returned partial agreement. DexScreener was cached, Helius was live through the Solana fallback, RugCheck, Raydium, Nansen, and Flux were live, and Birdeye was in quota cooldown. Live trading remained false.

API reliability on this run: 9 of 11 probes succeeded, 81.82%. CoinGecko, Coinbase, DexScreener, Raydium, RugCheck, GoPlus, Nansen, and holder measurement succeeded. Binance returned HTTP 451. Birdeye was skipped for quota cooldown. GoPlus returned an authenticated BONK reading that was listed and not treated as a safety guarantee.

## Targets

The 50-70% trading win rate target was not met on the independent delayed sample. The original annual 45.45% result also sits below that range. No strategy was refit, and no safeguard was weakened.

Live flags remain false. `ALEXIS_LIVE_EXECUTION_HARD_OFF` remains true. No real order, signature, or broadcast was made.

## Recommended improvements, for owner approval only

1. Judge any later paper change on one-bar delayed fills. Same-bar fills overstated the annual result.
2. Keep the current entry, exposure, stop, slippage, and security vetoes unless a later approved study uses a separate holdout and does not fit to these windows.
3. Record measured liquidity with future paper decisions, because daily historical candles cannot support a historical liquidity test.
4. Treat Birdeye quota cooldown as a partial cross-check until quota recovers. Do not treat a missing Birdeye price as confirmation.
5. Do not depend on Binance from this network while it returns HTTP 451.
6. If whale interpretation is expanded, add measured large-transfer history and keep token-account share labeled as an account share, not an owner identity.
7. Do not raise trade frequency merely to reach the win-rate range. The missed-opportunity count includes moves the current risk rules reject.

These recommendations were not applied.
