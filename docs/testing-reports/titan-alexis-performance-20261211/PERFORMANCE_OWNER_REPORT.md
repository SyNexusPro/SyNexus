# TITAN AI — Alexis Performance Upgrade Owner Report

Generated: 2026-12-13T14:43:02.974Z

## Hard constraints

- Live execution hard-off: **true**
- Live trading enabled env: `false`
- Mode: paper / simulation only. No live trading was enabled.
- No new paid APIs were introduced.
- Baseline SMA strategy retained for comparison; candidates promote only after OOS validation.

## Previous vs updated win rates

| Asset | Previous WR | Baseline full-sample WR | Improved full-sample WR | Walk-forward OOS WR | Promoted |
| --- | ---: | ---: | ---: | ---: | --- |
| SOL | 46.67% | 13.99% | 29.23% | 48.15% | YES |
| BTC | 28% | 13.14% | 26.23% | 28.13% | NO |
| ETH | 23% | 13.43% | 27.27% | 30.3% | NO |

Full-sample win rates are diagnostic only. **Promotion requires walk-forward OOS superiority without overfitting flags.**

## Per-asset metrics (improved candidate, full sample)

### SOL

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=2042, baseline=436 (target ≥1000: met)
- Executed / rejected: 65 / 1977
- Net return after fees: -4.4084% (baseline -26.6467%)
- Max drawdown: 4.8597% (baseline 27.2003%)
- Profit factor: 0.4631
- Risk-to-reward: 1.1212
- Fees paid (fraction of unit equity): 0.025227
- Walk-forward OOS: WR=48.15% return=0.5135% promote=true
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; profit_factor_ge_1.2; drawdown_not_worse_than_baseline
- Reject reasons: none
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":375,"whipsaw_entry":162,"insufficient_momentum":279,"fee_drag":32}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":29.23,"samples":65},"sentiment":{"accuracy":29.23,"samples":65},"whale":{"accuracy":30.77,"samples":65},"security":{"accuracy":29.23,"samples":65},"liquidity":{"accuracy":29.23,"samples":65},"risk":{"accuracy":29.23,"samples":65},"validation":{"accuracy":29.23,"samples":65}}

### BTC

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=2287, baseline=449 (target ≥1000: met)
- Executed / rejected: 61 / 2226
- Net return after fees: -3.2805% (baseline -27.3908%)
- Max drawdown: 3.4355% (baseline 27.4101%)
- Profit factor: 0.4156
- Risk-to-reward: 1.1688
- Fees paid (fraction of unit equity): 0.023863
- Walk-forward OOS: WR=28.13% return=-0.6597% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: fold_1_train_oos_gap_27.0
- Investigation failure modes (baseline): {"trend_exit_valid":390,"insufficient_momentum":345,"whipsaw_entry":157,"fee_drag":30}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":26.23,"samples":61},"sentiment":{"accuracy":39.34,"samples":61},"whale":{"accuracy":34.43,"samples":61},"security":{"accuracy":26.23,"samples":61},"liquidity":{"accuracy":26.23,"samples":61},"risk":{"accuracy":26.23,"samples":61},"validation":{"accuracy":26.23,"samples":61}}

### ETH

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=2086, baseline=469 (target ≥1000: met)
- Executed / rejected: 66 / 2020
- Net return after fees: -2.7235% (baseline -29.0161%)
- Max drawdown: 3.8068% (baseline 29.0008%)
- Profit factor: 0.5486
- Risk-to-reward: 1.4629
- Fees paid (fraction of unit equity): 0.019383
- Walk-forward OOS: WR=30.3% return=-0.4101% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":405,"whipsaw_entry":173,"insufficient_momentum":343,"fee_drag":26,"end_of_series":1}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":27.27,"samples":66},"sentiment":{"accuracy":27.27,"samples":66},"whale":{"accuracy":34.85,"samples":66},"security":{"accuracy":27.27,"samples":66},"liquidity":{"accuracy":27.27,"samples":66},"risk":{"accuracy":27.27,"samples":66},"validation":{"accuracy":27.27,"samples":66}}

## API functionality and utilization

- helius: ok=true detail={"configured":true,"ok":true,"reason":"ready","slot":481045491}
- alchemy: ok=true detail={"configured":true,"ok":true,"reason":"ready","blockNumber":26622009}
- flux: ok=true detail={"ok":true,"freshness":"LIVE","slot":481045495}
- birdeye: ok=true detail={"ok":true,"freshness":"LIVE","priceUsd":0.000001890456119714502}
- raydium: ok=true detail={"ok":true,"freshness":"LIVE","liquidityUsd":68747.64,"priceUsd":0.0000018913265380767521}
- rugcheck: ok=true detail={"ok":false,"freshness":"UNAVAILABLE","scoreNormalised":null}
- dexscreener: ok=true detail={"ok":true,"freshness":"LIVE","liquidityUsd":181538.07}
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
