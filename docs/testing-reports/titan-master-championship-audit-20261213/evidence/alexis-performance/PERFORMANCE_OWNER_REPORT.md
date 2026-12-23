# TITAN AI — Alexis Performance Upgrade Owner Report

Generated: 2026-12-13T12:25:31.310Z

## Hard constraints

- Live execution hard-off: **true**
- Live trading enabled env: `false`
- Mode: paper / simulation only. No live trading was enabled.
- No new paid APIs were introduced.
- Baseline SMA strategy retained for comparison; candidates promote only after OOS validation.

## Previous vs updated win rates

| Asset | Previous WR | Baseline full-sample WR | Improved full-sample WR | Walk-forward OOS WR | Promoted |
| --- | ---: | ---: | ---: | ---: | --- |
| SOL | 46.67% | 13.99% | 21.85% | 28.57% | NO |
| BTC | 28% | 13.14% | 25.26% | 26.53% | NO |
| ETH | 23% | 13.46% | 25.23% | 21.15% | NO |

Full-sample win rates are diagnostic only. **Promotion requires walk-forward OOS superiority without overfitting flags.**

## Per-asset metrics (improved candidate, full sample)

### SOL

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=1805, baseline=436 (target ≥1000: met)
- Executed / rejected: 119 / 1686
- Net return after fees: -8.7529% (baseline -26.6467%)
- Max drawdown: 9.2826% (baseline 27.2003%)
- Profit factor: 0.4798
- Risk-to-reward: 1.7161
- Fees paid (fraction of unit equity): 0.056218
- Walk-forward OOS: WR=28.57% return=-0.4902% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":375,"whipsaw_entry":162,"insufficient_momentum":279,"fee_drag":32}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":21.85,"samples":119},"sentiment":{"accuracy":38.66,"samples":119},"whale":{"accuracy":23.53,"samples":119},"security":{"accuracy":21.85,"samples":119},"liquidity":{"accuracy":21.85,"samples":119},"risk":{"accuracy":21.85,"samples":119},"validation":{"accuracy":21.85,"samples":119}}

### BTC

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=2151, baseline=449 (target ≥1000: met)
- Executed / rejected: 95 / 2056
- Net return after fees: -7.2301% (baseline -27.3908%)
- Max drawdown: 7.3698% (baseline 27.4101%)
- Profit factor: 0.3282
- Risk-to-reward: 0.9709
- Fees paid (fraction of unit equity): 0.045463
- Walk-forward OOS: WR=26.53% return=-2.5979% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":390,"insufficient_momentum":345,"whipsaw_entry":157,"fee_drag":30}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":25.26,"samples":95},"sentiment":{"accuracy":48.42,"samples":95},"whale":{"accuracy":31.58,"samples":95},"security":{"accuracy":25.26,"samples":95},"liquidity":{"accuracy":25.26,"samples":95},"risk":{"accuracy":25.26,"samples":95},"validation":{"accuracy":25.26,"samples":95}}

### ETH

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=1905, baseline=468 (target ≥1000: met)
- Executed / rejected: 107 / 1798
- Net return after fees: -6.4747% (baseline -28.9759%)
- Max drawdown: 6.4887% (baseline 28.977%)
- Profit factor: 0.4924
- Risk-to-reward: 1.4589
- Fees paid (fraction of unit equity): 0.041294
- Walk-forward OOS: WR=21.15% return=-2.1798% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":405,"whipsaw_entry":172,"insufficient_momentum":342,"fee_drag":26}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":25.23,"samples":107},"sentiment":{"accuracy":47.66,"samples":107},"whale":{"accuracy":28.04,"samples":107},"security":{"accuracy":25.23,"samples":107},"liquidity":{"accuracy":25.23,"samples":107},"risk":{"accuracy":25.23,"samples":107},"validation":{"accuracy":25.23,"samples":107}}

## API functionality and utilization

- helius: ok=true detail={"configured":true,"ok":true,"reason":"ready","slot":481007080}
- alchemy: ok=true detail={"configured":true,"ok":true,"reason":"ready","blockNumber":26621323}
- flux: ok=true detail={"ok":true,"freshness":"LIVE","slot":481007082}
- birdeye: ok=true detail={"ok":true,"freshness":"LIVE","priceUsd":0.0000018802523369006814}
- raydium: ok=true detail={"ok":true,"freshness":"LIVE","liquidityUsd":68426.94,"priceUsd":0.0000018825015812112347}
- rugcheck: ok=true detail={"ok":false,"freshness":"UNAVAILABLE","scoreNormalised":null}
- dexscreener: ok=true detail={"ok":true,"freshness":"LIVE","liquidityUsd":180905.97}
- coinbaseCandles: used for historical OHLCV (verified by successful candle counts above)

## Remaining weaknesses

- Hourly OHLC cannot fully proxy whale identity, order-book depth, or cross-venue liquidity; proxies are labeled as such.
- Specialist historical accuracy weights start from priors until enough journaled outcomes accumulate.
- 70–80% win rate is a target, not a guarantee; promotion is withheld when OOS evidence is insufficient or overfitting is detected.
- High rejection rates improve selectivity but reduce trade count; profitability must be judged with profit factor and return, not win rate alone.

## Recommended improvements

1. Continue journaling paper outcomes and re-weight specialist accuracy monthly from verified results only.
2. Add optional owner-approved data sources only after cost approval; do not add paid APIs silently.
3. Expand multi-timeframe confirmation (1h entry + 4h trend) once more history is cached locally.
4. Keep live trading hard-off until the owner explicitly approves after reviewing promote=true assets.
5. Re-run this benchmark after each strategy parameter change; never declare success from in-sample metrics alone.

## Success declaration

Improvements are **not** declared successful unless walk-forward `promote=true` for that asset.
This report records measured results without fabricating a 70–80% outcome.
