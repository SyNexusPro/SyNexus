/**
 * Builds RISK_OPTIMIZATION_REPORT.md and per-trade exit CSVs from STUDY_RESULTS.json and the holdout
 * trade ledgers. Reads results only. Nothing is filtered: every trade and every loss is listed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join(process.cwd(), "docs/testing-reports/alexis-risk-opt-20261216");
const study = JSON.parse(readFileSync(join(DIR, "STUDY_RESULTS.json"), "utf8"));
type Trade = Record<string, string | number | boolean | undefined> & { asset: string };
const ledgers: Record<string, Trade[]> = {
  "BASELINE 12% stop + 10% giveback": JSON.parse(readFileSync(join(DIR, "HOLDOUT_TRADE_EXITS_BASELINE12.json"), "utf8")),
  "SELECTED stack (cooldown 72h, no profit trail)": JSON.parse(readFileSync(join(DIR, "HOLDOUT_TRADE_EXITS.json"), "utf8")),
  "ALT win-rate priority (profit trail arm 4x cost, give back 35%)": JSON.parse(readFileSync(join(DIR, "HOLDOUT_TRADE_EXITS_ALT_PROFIT_TRAIL.json"), "utf8")),
};
const holdoutKey = (needle: string) => Object.keys(study.holdout).find((k) => k.startsWith(needle))!;
const H = {
  desk: study.holdout[holdoutKey("DESK-BUG")],
  base: study.holdout[holdoutKey("BASELINE 12%")],
  promoted: study.holdout[holdoutKey("EXISTING promoted")],
  selected: study.holdout[holdoutKey("stack + cooldown 72")],
  alt: study.holdout[holdoutKey("ALT")],
};
const n2 = (x: number | null | undefined, d = 2) => (x == null || Number.isNaN(x) ? "n/a" : Number(x).toFixed(d));

function row(name: string, h: { pooled: Record<string, number | Record<string, number>> }): string {
  const p = h.pooled as Record<string, number>;
  return `| ${name} | ${p.trades} | ${n2(p.winRate, 1)}% | ${n2(p.meanReturnPct)}% | ${n2(p.meanMaxDdPct)}% | ${n2(p.profitFactor)} | +${n2(p.avgWinPct)}% | ${n2(p.avgLossPct)}% | ${n2(p.expectancyPct, 3)}% | ${n2(p.feesPaid * 100)}% / ${n2(p.slippagePaid * 100)}% |`;
}

function perAsset(name: string, h: { perAsset: Record<string, number | string>[] }): string {
  const lines = [`\n#### ${name}\n`, "| Asset | Trades | Win rate | Net return | Max DD | Profit factor | Avg win | Avg loss | Fees | Slippage |", "| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |"];
  for (const a of h.perAsset) {
    lines.push(`| ${a.asset} | ${a.trades} | ${n2(a.winRate as number, 1)}% | ${n2(a.returnPct as number)}% | ${n2(a.maxDrawdownPct as number)}% | ${n2(a.profitFactor as number)} | +${n2(a.avgWinPct as number)}% | ${n2(a.avgLossPct as number)}% | ${n2((a.fees as number) * 100)}% | ${n2((a.slippage as number) * 100)}% |`);
  }
  return lines.join("\n");
}

function exitTally(trades: Trade[]): string {
  const by = new Map<string, { n: number; wins: number; pnl: number }>();
  for (const t of trades) {
    const k = String(t.exitReason);
    const r = by.get(k) ?? { n: 0, wins: 0, pnl: 0 };
    r.n += 1;
    r.wins += t.win ? 1 : 0;
    r.pnl += Number(t.pnlPct);
    by.set(k, r);
  }
  const lines = ["| Exit reason | Trades | Wins | Win rate | Sum of net PnL% (per-trade, after fees) |", "| --- | ---: | ---: | ---: | ---: |"];
  for (const [k, r] of [...by.entries()].sort((a, b) => b[1].n - a[1].n)) lines.push(`| ${k} | ${r.n} | ${r.wins} | ${n2((r.wins / r.n) * 100, 1)}% | ${n2(r.pnl)} |`);
  return lines.join("\n");
}

const csvEsc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const files: string[] = [];
for (const [name, trades] of Object.entries(ledgers)) {
  const slug = name.split(" ")[0]!.toLowerCase() + "_" + name.replace(/[^A-Za-z0-9]+/g, "-").slice(0, 30);
  const file = `EXITS_${slug}.csv`;
  const cols = ["asset", "entryIndex", "exitIndex", "holdBars", "regime", "entryPrice", "exitPrice", "grossPnlPct", "feesPct", "pnlPct", "win", "exitReason", "stopPct", "exitDetail"];
  writeFileSync(join(DIR, file), [cols.join(","), ...trades.map((t) => cols.map((c) => csvEsc(t[c])).join(","))].join("\n"));
  files.push(`- \`${file}\` — ${trades.length} trades (${name})`);
}

const bh = study.buyAndHoldPct as Record<string, Record<string, number>>;
const bhAvg = (seg: string) => Object.values(bh).reduce((s, v) => s + v[seg]!, 0) / Object.keys(bh).length;
const sens = study.costSensitivityHoldout as Record<string, Record<string, number>>;

const md = `# Alexis risk-management optimization report

Generated ${new Date().toISOString()} from \`STUDY_RESULTS.json\`. Paper only. Live trading hard-off. No trade or loss is excluded.

## Method (how this avoids fooling itself)

- Data: real public hourly candles (Coinbase Exchange public API), 12 assets, ~8,400 bars each (2025-12-31 to 2026-12-16).
- Split by time: **dev** first 50% (select), **validation** next 25% (confirm), **holdout** last 25% (reported once, never used to select).
- A change is adopted only if dev improves **and** validation does not get worse. Every candidate in every stage is printed in \`STUDY_RESULTS.json\` (stages S1-S9).
- Costs: 0.25% fee + 0.10% slippage per side (0.70% round trip). Every number below is net of those.
- Indicators use only bars before each decision (no look-ahead). Stops are checked before targets on the same bar (pessimistic).
- Net return is the mean per-asset account return with 25% of the account deployed per trade. Fees/slippage are summed over the 12 assets, as % of each starting account.

## Context you must read first

- **The holdout period was a severe bear market.** Buy-and-hold over the holdout averaged **${n2(bhAvg("holdout"))}%** across the 12 assets (dev ${n2(bhAvg("dev"))}%, validation +${n2(bhAvg("val"))}%). A long-only spot system cannot make money by being right about direction in that window.
- **No tested configuration was net-profitable on the unseen holdout.** Risk-management changes reduced losses, drawdown and churn and raised win rate. They did not create profit.

## Holdout results (unseen data, run once)

| Config | Trades | Win rate | Net return | Max DD (mean) | Profit factor | Avg win | Avg loss | Expectancy / trade | Fees / slippage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
${row("DESK-BUG replica (what the desk actually did: enter always, forced 1-bar exit)", H.desk)}
${row("BASELINE 12% stop + 10% giveback (intended design)", H.base)}
${row("Existing promoted SOL v4 candidate (as shipped)", H.promoted)}
${row("**SELECTED** stack, cooldown 72h, no profit trail", H.selected)}
${row("ALT win-rate priority: stack + profit trail", H.alt)}

### Win-rate target

| Comparison | Win-rate change | 
| --- | ---: |
| SELECTED vs BASELINE 12% | ${n2(H.selected.pooled.winRate - H.base.pooled.winRate, 1)} pts |
| SELECTED vs DESK-BUG replica | ${n2(H.selected.pooled.winRate - H.desk.pooled.winRate, 1)} pts |
| ALT vs BASELINE 12% | ${n2(H.alt.pooled.winRate - H.base.pooled.winRate, 1)} pts |
| ALT vs DESK-BUG replica | ${n2(H.alt.pooled.winRate - H.desk.pooled.winRate, 1)} pts |

The +10-point target is met by ALT, and by SELECTED against the desk's real behaviour, but **SELECTED does not clear +10 against the intended baseline (+${n2(H.selected.pooled.winRate - H.base.pooled.winRate, 1)} pts)**. ALT raises win rate by trimming winners (avg win ${n2(H.alt.pooled.avgWinPct)}% vs avg loss ${n2(H.alt.pooled.avgLossPct)}%), and it was worse than SELECTED on validation expectancy, so it is reported but **not** promoted as profit-validated.

### Cost sensitivity on the holdout (same trades, different cost model)

| Cost model | Config | Win rate | Net return | Profit factor | Max DD |
| --- | --- | ---: | ---: | ---: | ---: |
${Object.entries(sens)
  .map(([k, v]) => `| ${k.split(" | ")[0]} | ${k.split(" | ")[1]} | ${n2(v.winRate, 1)}% | ${n2(v.meanReturnPct)}% | ${n2(v.profitFactor)} | ${n2(v.meanMaxDdPct)}% |`)
  .join("\n")}

Even at very low costs (0.07% per side) the selected stack stays net negative on the holdout. Costs are a drag, not the only cause.

## Performance by cryptocurrency (holdout)
${perAsset("SELECTED stack", H.selected)}
${perAsset("BASELINE 12% stop + 10% giveback", H.base)}
${perAsset("ALT profit trail", H.alt)}

## Exact reasons for every exit (holdout)

Every trade is in the CSVs, one row each, with the exact trigger text:

${files.join("\n")}

### SELECTED stack, exits by reason
${exitTally(ledgers["SELECTED stack (cooldown 72h, no profit trail)"]!)}

### BASELINE, exits by reason
${exitTally(ledgers["BASELINE 12% stop + 10% giveback"]!)}

### ALT, exits by reason
${exitTally(ledgers["ALT win-rate priority (profit trail arm 4x cost, give back 35%)"]!)}

## Stage-by-stage answers to your ten items

See \`STUDY_RESULTS.json\` stages S1-S9 for every candidate (dev and validation).

1. **Premature closures.** Root cause identified before any change: the spotter's neutral line "Recent mint activity signatures=N. This is activity, not a named whale identity." matched the desk's \`/whale|concentration/i\` check, so \`suspiciousWhale\` was true every cycle and every open position was exited on the next cycle at about +/-0.1%. Reproduced live with \`scripts/alexis-exit-diagnostic.mjs\` (SOL, 5 rounds: the only exit reason that fired was "Suspicious whale activity", price moves were -0.09% to +0.09%, liquidity ratio ~1.00). Fixed with \`isSuspiciousWhaleSignal\` plus a unit test.
2. **Stops 1% / 2% / 3% vs 12%.** Tighter fixed stops did not help. At the baseline: 1% stop win rate fell to 13.0% dev / 13.8% validation (vs 20.7% / 21.8% at 12%) and expectancy worsened; 2% and 3% were roughly neutral. Inside the final stack, 1% stop was worse on validation (PF 1.00 vs 2.00); 2% and 3% were within noise of 12%. **12% retained.**
3. **Peak giveback and trailing protection.** The desk's giveback (10% from peak, only while in profit) can only fire after a peak of about +11% over entry, so it almost never fires; verified in the engine (5 of 1,030 exits on dev). A fee-aware profit trail that arms only after peak gain >= 2/3/4 x round-trip cost raised win rate substantially (up to ~54% validation) but cut average win to about 1% against an average loss of about 2.4%, so expectancy and profit factor got worse. **Not adopted as the default; kept as ALT.**
4. **Volatility-adjusted stops per asset.** Tested 1 / 1.5 / 2 / 3 x ATR with clamps. Tighter ATR stops lost more often; 3x ATR matched the fixed 12% within noise. **Implemented in the engine (\`volStopAtrMult\`), not adopted** because it did not beat the fixed stop on validation.
5. **Expected return must exceed round-trip cost.** Adopted: expected move (3 x ATR%) must be at least 3 x the 0.70% round-trip cost. Cut trades 18% on dev and raised validation profit factor from 0.90 to 1.02. Live in the guard.
6. **Regime classification.** The legacy classifier almost never reports "volatile" on hourly majors (absolute 2.8% ATR floor). A per-asset volatility-relative classifier (v2) was built and tested. It did not improve validated results as a gate, so the **legacy gate is kept for entries**; v2 is used to **label** regimes. Previously every desk fill was hard-coded "bullish", which made the learner's regime gates impossible to learn. That label bug is fixed behind the guard.
7. **Specialist weighting from verified performance.** "Verified" weighting (accuracy = measured lift of a specialist's approvals over the overall win rate, neutral 0.5 until 30 samples) is now implemented and wired. **It makes identical entry decisions to the assumed priors in the backtest** (same trades, same win rate) because the consensus votes are derived from the same candle features that already gate entries, so consensus adds no independent information there. The desk's displayed "specialist accuracy" numbers (0.55 / 0.5 / 0.5 / 0.9 / 0.7 / 0.75 / 0.6) are assumed priors, not measurements, until real closed trades accumulate.
8. **Repeated buying and selling.** Entry cooldown after any exit (72 bars adopted by the dev+validation rule; it scored better than 24 bars on dev but cut trade count about 28%). Stops, giveback, trend exits, security and liquidity exits and the capital ceiling are **never** delayed (unit-tested).
9. **Backtest + new 24-hour paper evaluation.** Backtest done (above). The 24-hour evaluation is a separate run (see the run folder). With a 72-hour cooldown the desk makes very few trades per day, so a 24-hour run **cannot** statistically confirm a win-rate gain. It is an operational check of the guard, ledger and exits.
10. **+10-point win-rate target.** See table above. Prioritizing profitability, profit factor and drawdown: profit factor went from ${n2(H.base.pooled.profitFactor)} to ${n2(H.selected.pooled.profitFactor)}, mean drawdown from ${n2(H.base.pooled.meanMaxDdPct)}% to ${n2(H.selected.pooled.meanMaxDdPct)}%, net return from ${n2(H.base.pooled.meanReturnPct)}% to ${n2(H.selected.pooled.meanReturnPct)}%. All better than baseline, none positive.

## Promotion status

- **Promoted (always on):** the false-whale exit fix, and exit-trigger text recorded on every exit. These are correctness fixes.
- **Candidate, flag-gated (\`ALEXIS_RISK_GUARD=1\`), paper only:** entry gate, trend exit, anti-churn cooldown, after-fee win accounting, regime labels, exit ledger.
- **Not promoted:** any claim that this is profitable. It was not on the unseen holdout. Do not promote profit-based settings until a run beats cost on unseen data.

## Limits

- One 12-asset, 1-year sample dominated by a bear leg; holdout trade count (149 selected) gives roughly +/-7 points of win-rate uncertainty.
- Hourly candles from a single public venue; the desk's real 2-minute SOL/BONK DEX marks are not the same series.
- Dev/validation selection used many candidates; some adopted settings may be tuned to the sample. That is why the holdout was run once and reported unchanged.
`;
writeFileSync(join(DIR, "RISK_OPTIMIZATION_REPORT.md"), md);
console.log("wrote report");
