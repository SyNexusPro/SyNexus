# TITAN AI — Alexis Performance Upgrade Owner Report

Generated: 2026-12-12T00:20:44.684Z

## Hard constraints

- Live execution hard-off: **true**
- Live trading enabled env: `false`
- Mode: paper / simulation only. No live trading was enabled.
- No new paid APIs were introduced.
- Baseline SMA strategy retained for comparison; candidates promote only after OOS validation.

## Previous vs updated win rates

| Asset | Previous WR | Baseline full-sample WR | Improved full-sample WR | Walk-forward OOS WR | Promoted |
| --- | ---: | ---: | ---: | ---: | --- |
| SOL | 46.67% | 14.06% | 22.41% | 29.17% | NO |
| BTC | 28% | 13% | 25.53% | 28% | NO |
| ETH | 23% | 13.49% | 25.93% | 24.53% | NO |

Full-sample win rates are diagnostic only. **Promotion requires walk-forward OOS superiority without overfitting flags.**

## Per-asset metrics (improved candidate, full sample)

### SOL

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=1841, baseline=441 (target ≥1000: met)
- Executed / rejected: 116 / 1725
- Net return after fees: -8.6246% (baseline -27.1564%)
- Max drawdown: 9.2104% (baseline 27.4905%)
- Profit factor: 0.4845
- Risk-to-reward: 1.6773
- Fees paid (fraction of unit equity): 0.054867
- Walk-forward OOS: WR=29.17% return=-0.6627% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":379,"whipsaw_entry":164,"insufficient_momentum":283,"fee_drag":32}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":22.41,"samples":116},"sentiment":{"accuracy":37.93,"samples":116},"whale":{"accuracy":23.28,"samples":116},"security":{"accuracy":22.41,"samples":116},"liquidity":{"accuracy":22.41,"samples":116},"risk":{"accuracy":22.41,"samples":116},"validation":{"accuracy":22.41,"samples":116}}

### BTC

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=2148, baseline=446 (target ≥1000: met)
- Executed / rejected: 94 / 2054
- Net return after fees: -7.0908% (baseline -27.179%)
- Max drawdown: 7.2307% (baseline 27.396%)
- Profit factor: 0.3328
- Risk-to-reward: 0.9705
- Fees paid (fraction of unit equity): 0.045014
- Walk-forward OOS: WR=28% return=-2.4663% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":388,"insufficient_momentum":344,"whipsaw_entry":155,"fee_drag":29}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":25.53,"samples":94},"sentiment":{"accuracy":46.81,"samples":94},"whale":{"accuracy":31.91,"samples":94},"security":{"accuracy":25.53,"samples":94},"liquidity":{"accuracy":25.53,"samples":94},"risk":{"accuracy":25.53,"samples":94},"validation":{"accuracy":25.53,"samples":94}}

### ETH

- Candles: 11200 (1h Coinbase)
- Opportunities evaluated: improved=1891, baseline=467 (target ≥1000: met)
- Executed / rejected: 108 / 1783
- Net return after fees: -6.4935% (baseline -28.8759%)
- Max drawdown: 6.5075% (baseline 28.8759%)
- Profit factor: 0.4931
- Risk-to-reward: 1.4089
- Fees paid (fraction of unit equity): 0.041642
- Walk-forward OOS: WR=24.53% return=-2.1554% promote=false
- Promote reasons: oos_beats_baseline_on_win_rate_and_return; drawdown_not_worse_than_baseline
- Reject reasons: oos_not_profitable
- Overfitting flags: none
- Investigation failure modes (baseline): {"trend_exit_valid":404,"whipsaw_entry":173,"insufficient_momentum":339,"fee_drag":25}
- Look-ahead guard: passed
- Agent accuracy (on executed trades): {"technical":{"accuracy":25.93,"samples":108},"sentiment":{"accuracy":48.15,"samples":108},"whale":{"accuracy":27.78,"samples":108},"security":{"accuracy":25.93,"samples":108},"liquidity":{"accuracy":25.93,"samples":108},"risk":{"accuracy":25.93,"samples":108},"validation":{"accuracy":25.93,"samples":108}}

## API functionality and utilization

- helius: ok=true detail={"configured":true,"ok":true,"reason":"ready","slot":480401405}
- alchemy: ok=true detail={"configured":true,"ok":true,"reason":"ready","blockNumber":26610521}
- flux: ok=true detail={"ok":true,"freshness":"LIVE","slot":480401408}
- birdeye: ok=true detail={"ok":true,"freshness":"LIVE","priceUsd":0.0000018972283887695945}
- raydium: ok=true detail={"ok":true,"freshness":"LIVE","liquidityUsd":69248.69,"priceUsd":0.0000018988057198621523}
- rugcheck: ok=true detail={"ok":true,"freshness":"LIVE","scoreNormalised":7}
- dexscreener: ok=true detail={"ok":true,"freshness":"LIVE","liquidityUsd":191050.82}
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
