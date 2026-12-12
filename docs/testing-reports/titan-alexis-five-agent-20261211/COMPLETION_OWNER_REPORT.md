# Alexis completion and intelligence validation — owner report

Date: 2026-12-11
Branch: `upgrade/alexis-five-agent-20261211`
Checkpoint commit before this completion work: `8d70ecfeaea65d6353e144a7c3fd4e876f61240f`
Production deployment: not performed
Production database migration: not applied
Live trading: hard-off
Funds spent: none
Additional APIs purchased: none

## Checkpoint and protection

The request referred to 293 changed files. The measured counts at the start of this completion pass were:

- 21 working-tree paths on the upgrade branch
- 15 files changed relative to `release/blocker-remediation-20261211`
- 580 files changed relative to `main`

Those counts are the actual review set. Existing work was preserved.

- Recoverable filesystem checkpoint: `/Users/chrisdebates/Documents/SyNexus-Checkpoint-Alexis-Completion-20261211`
- Git checkpoint commit: `8d70ecfeaea65d6353e144a7c3fd4e876f61240f`
- Baseline tags remain `baseline/synexus-verified-20261211` and `synexus-baseline-20261211`
- Forward-only gate passed before and after this work
- Regression gate before completion changes: 316 passed, 0 failed
- Locked Hera companion hashes for `companion.css` and `main.tsx` still match

The credential-length file `docs/testing-reports/titan-ai-exam-20261208/ENV_LOCAL_BACKUP_KEYS_REDACTED.txt` remains uncommitted.

## Completed work

### Spotter monitoring

Spotter can scan approved watched mints on a 60-second interval and on demand. The current watchlist is BONK and wrapped SOL. Each scan reads DexScreener, Raydium, Birdeye, RugCheck, Nansen, Helius, FluxRPC, Jupiter, GoPlus, and holder concentration.

A live BONK scan recorded prices from DexScreener, Raydium, and Birdeye, live security and chain readings, and recent mint activity of 8 signatures. Missing market data and inactive markets are recorded separately. Repeated signals are deduplicated. Tokens are identified by chain and mint.

### Five-agent communication

Spotter publishes a shared snapshot. Researcher, Challenger, Risk Manager, and Order Operator read that shared record through the permissioned coordinator. The agent bus rejects a detection published by a role that is not allowed to detect.

### Persistent journal migration

The additive migration was applied only in an isolated PGlite memory database.

- Tables created: `alexis_intelligence_journal`, `alexis_trade_tickets`, `alexis_capital_reservations`
- Insert succeeded
- Update by the test role was blocked
- Delete by the test role was blocked
- The inserted row remained unchanged
- Production was not modified

### Paper position protection

Paper positions can be opened within exposure limits. Exposure above the hard ceiling is rejected. Stop-loss, liquidity withdrawal, and scam or security warnings produce a simulated emergency exit. The result is not treated as a guaranteed sale or a guaranteed maximum loss.

### Order Operator simulation

The operator accepts only an approved ticket, validates recipient, programs, amount, expiry, and instruction hash, simulates the order, and reconciles it against the simulated ledger. Duplicate submissions are rejected. Success is not claimed. Live submission remains off.

### Owner dashboard and Alexis controls

A signed-in owner session reached `/api/owner/intelligence` with status 200. Scan, start-monitor, and stop-monitor actions returned 200. `/api/owner/integrations` returned 200.

Local Alexis routing previously returned 404 for authenticated requests because the development middleware strips the mounted path. Route matching now uses the original request path. After that fix:

- Session, lockdown, legion, specialists, workers, sandbox, observability, memory, division, and agent messages returned 200
- Config, start, pause, and stop returned 200
- Briefing, learn, and agent message posts returned 200
- Emergency stop returned 200 and set `emergency_stop`
- While emergency stop was active, screen returned 422 with "Emergency stop is active."
- After emergency stop was cleared, BONK screen returned 200 and allowed the paper screen. The detail included the authenticated GoPlus reading and stated that clearance is not a safety guarantee.
- The first paper request returned 422 because duplicate-order prevention saw the screen proposal. A later paper request returned 200 with status `paper_fill`. The note recorded estimated fees of 0.000105 SOL and slippage of 1 bp. PnL was not claimed.
- Session was left stopped, paper mode, live execution false

Without an owner grant, `/owner/intelligence` still redirects to the public home. The Alexis page still renders Start, Pause, Emergency Stop, Stop, settings, and the risk screen. Those buttons stay disabled until a signed-in Alexis session loads.

### Hera access

Hera now has a read-only `alexis_oversight` tool. A research question about Alexis monitoring, performance, risk, and operational status returned the recorded oversight text, including watched mints, journal integrity, freeze state, and live-execution hard-off. Hera reported the provider probe state of that process. The dedicated API audit below is the live connectivity record.

## API status

| Provider | Connectivity | Authentication / access | Accuracy or result | Utilization |
| --- | --- | --- | --- | --- |
| Helius | ready, slot 480284903 | configured | health probe succeeded | Hera, paper market, Spotter |
| Alchemy ETH | ready, block 26608446 | configured | probe succeeded, failover unused | Hera wallet intelligence |
| Alchemy networks | ETH, Base, Polygon, BNB, Avalanche, Arbitrum, Solana, Bitcoin, Bitcoin Cash, ETH Sepolia, and Base Sepolia all ready | configured | all 11 probes returned ready | Alchemy client |
| FluxRPC | LIVE, slot 480284927 | configured | slot probe succeeded | cross-verify and Spotter |
| Birdeye | LIVE | configured | BONK price 0.00000186443 | paper market, cross-verify, Spotter |
| Raydium | LIVE | public endpoint | BONK price 0.00000186910, liquidity 67939.68, reported 24h volume 0 | paper market, Spotter |
| DexScreener | LIVE | public endpoint | BONK price 0.000001868, liquidity 179919.95 | Hera, paper market, Spotter |
| RugCheck | LIVE | configured | normalized score 7, rugged null | paper market, Spotter |
| Nansen | LIVE | configured | credits used 1 | cross-verify and Spotter |
| Jupiter | quote returned | configured | 0.1 SOL round trip loss 0.01%; quote was not sent | route comparison and Spotter |
| GoPlus | authenticated reading | configured | BONK allowed true, listed true, guarantee false | Hera, Alexis, SyNScan, Spotter |
| CoinGecko | HTTP 200 | keyed | SOL price 56.72 | market reads |
| GeckoTerminal | HTTP 200 | public | 20 BONK pools returned | token resolution and launch watch |
| CoinAlyze | HTTP 200 with the configured key; HTTP 401 without it | configured | exchange list request succeeded | key is present; current source has no CoinAlyze caller |
| Coinbase Exchange | daily candles returned | public | 750 samples each for SOL-USD, BTC-USD, and ETH-USD | paper evaluation in this pass |

BONK prices from Raydium, DexScreener, and Birdeye differed by 0.25%. Raydium liquidity and DexScreener liquidity differed because they measure different pool sets. That difference is recorded and is not treated as a price conflict.

Cross-verify agreement was `aligned`. DexScreener, Helius, Birdeye, RugCheck, and Raydium were LIVE. Nansen and Flux were CACHED on that call.

Rate-limit remaining headers were not present on the CoinAlyze response. Birdeye quota cooling was not active during this check. No provider response was treated as independent confirmation of another provider that shares its upstream.

## Paper performance

These figures are simulated. They are not wallet results and do not guarantee future performance.

Regime windows are 60 daily candles. Net return is the sum of window returns after the evaluator's fees. Risk-adjusted return is window return divided by maximum drawdown.

### SOL-USD, 750 samples

| Regime | Windows | Trades | Win rate | Net return sum | Max drawdown | Fees |
| --- | --- | --- | --- | --- | --- | --- |
| Bullish | 2 | 3 | 66.67% | 2.79% | 0.54% | 0.001585 |
| Bearish | 3 | 3 | 66.67% | 0.83% | 0.97% | 0.001522 |
| Sideways | 1 | 1 | 100% | 0.70% | 0.25% | 0.000518 |
| Volatile | 6 | 9 | 55.56% | 3.72% | 1.24% | 0.004597 |

Historical segment: 15 trades, win rate 46.67%, return -0.22%, max drawdown 3.97%, fees 0.007594, risk-adjusted return -0.055.
Forward segment: 7 trades, win rate 57.14%, return 2.65%, max drawdown 1.31%, fees 0.003624, risk-adjusted return 2.023.

### BTC-USD, 750 samples

| Regime | Windows | Trades | Win rate | Net return sum | Max drawdown | Fees |
| --- | --- | --- | --- | --- | --- | --- |
| Bullish | 4 | 6 | 83.33% | 2.66% | 0.72% | 0.003072 |
| Bearish | 4 | 1 | 100% | 0.59% | 0.03% | 0.000515 |
| Sideways | 4 | 3 | 33.33% | 0.04% | 0.31% | 0.001503 |
| Volatile | 0 | 0 | not measured | 0 | 0 | 0 |

Historical segment: 14 trades, win rate 28.57%, return -0.58%, max drawdown 2.17%, fees 0.007002, risk-adjusted return -0.267.
Forward segment: 8 trades, win rate 37.50%, return -0.39%, max drawdown 1.77%, fees 0.003974, risk-adjusted return -0.22.

### ETH-USD, 750 samples

| Regime | Windows | Trades | Win rate | Net return sum | Max drawdown | Fees |
| --- | --- | --- | --- | --- | --- | --- |
| Bullish | 4 | 8 | 37.50% | 0.65% | 1.91% | 0.004014 |
| Bearish | 3 | 1 | 100% | 0.40% | 0.21% | 0.000511 |
| Sideways | 2 | 3 | 0% | -0.75% | 1.01% | 0.00148 |
| Volatile | 3 | 3 | 66.67% | 4.07% | 0.78% | 0.001618 |

Historical segment: 21 trades, win rate 23.81%, return 0.59%, max drawdown 4.74%, fees 0.010785, risk-adjusted return 0.124.
Forward segment: 8 trades, win rate 37.50%, return -0.80%, max drawdown 1.51%, fees 0.003973, risk-adjusted return -0.53.

The earlier annual SOL paper record remains 11 trades and a 45.45% win rate. That record was not rewritten.

Entry acceptance, measured as trades divided by trades plus rejected entries, stayed between 3.8% and 5.5% on the historical and forward segments because most bars failed the existing entry rule. That figure is not execution accuracy.

Simulated execution accuracy on the defined Order Operator cases was complete for the tested approvals, duplicates, missing approvals, and unauthorized recipients. That is software behavior on defined cases, not a live fill rate.

## Software reliability

- Five-agent suite and completion suite: all defined cases in those files passed
- Full regression gate after the new coverage: 324 passed, 0 failed, 71 suites
- Forward-only gate: passed
- TypeScript project check: passed
- Defined operational and security cases in the Alexis suites passed. That result is not a 99% trading-accuracy measurement.

## Remaining limitations

- Spotter continuously monitors the configured watchlist only. It does not scan every listed market.
- The monitor runs inside the server process and starts only when requested.
- Paper positions and the intelligence journal remain process-local until the owner approves durable storage.
- The journal migration is validated in the isolated test database and is not applied to production.
- The signed-in owner dashboard page was verified through the authenticated API. The browser session used for visual checks did not carry an owner grant, so the page redirected home as designed.
- CoinAlyze is configured and reachable, and the current application source does not call it.
- Start after emergency stop sets the session status to running while the emergency-stop rule remains active until it is cleared.
- Small regime samples can produce high win rates that are not statistically strong.
- This branch is not approved for production deployment.

## Release readiness

The isolated branch contains the completion work and the measured results above. It is ready for owner review. It is not ready for production deployment, production migration, or live trading without explicit owner approval.

Approval is required before production deployment, applying the journal migration, pushing this branch, or enabling live trading.
