/**
 * Alexis risk-management study. Paper backtests on real hourly candles. Live trading is not touched.
 *
 * Protocol (no peeking):
 *   - dev (first 50%) selects, val (next 25%) confirms a stage choice, holdout (last 25%) is run ONCE at the end.
 *   - Every candidate in every stage is printed. Losing trades are never excluded.
 *   - A stage change is adopted only if dev improves AND val does not get worse than the prior choice.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ASSETS, FEATURE_PARAMS, f, loadAsset, mkStrategy, pool, runSegment, type AssetData, type Pooled, type Sym } from "./labLib.js";
import { CANDIDATE_STRATEGIES, type AssetStrategy } from "../../lib/server/alexis/performance/strategies.js";

const OUT = join(process.cwd(), "docs/testing-reports/alexis-risk-opt-20261216");
mkdirSync(OUT, { recursive: true });

const V2 = { ...FEATURE_PARAMS, regimeMode: "v2", regimeTrendK: 0.6, regimeVolRank: 0.9 } as never;
const legacyData = ASSETS.map((s) => loadAsset(s)).filter(Boolean) as AssetData[];
const v2Data = ASSETS.map((s) => loadAsset(s, V2)).filter(Boolean) as AssetData[];

type Cfg = { label: string; strat: AssetStrategy; regime: "legacy" | "v2"; consensus?: boolean };

function evalCfg(cfg: Cfg, segName: "dev" | "val" | "holdout") {
  const data = cfg.regime === "v2" ? v2Data : legacyData;
  const rows = data.map((d) => {
    const seg = d.segs.find((s) => s.name === segName)!;
    return { asset: d.sym as Sym, stats: runSegment(d, seg, { ...cfg.strat, asset: d.sym as never }, { useConsensus: cfg.consensus }) };
  });
  return { rows, pooled: pool(rows) };
}

function line(label: string, dev: Pooled, val: Pooled) {
  const c = (p: Pooled) => `n=${String(p.trades).padStart(4)} WR ${f(p.winRate, 1).padStart(5)}% exp ${f(p.expectancyPct, 3).padStart(7)}% PF ${f(p.profitFactor).padStart(5)} ret ${f(p.meanReturnPct, 2).padStart(6)}% dd ${f(p.meanMaxDdPct, 2).padStart(5)}%`;
  console.log(`${label.padEnd(44)} DEV ${c(dev)} | VAL ${c(val)}`);
}

const log: Record<string, unknown>[] = [];
function stage(name: string, current: Cfg, candidates: Cfg[]): Cfg {
  console.log(`\n=== ${name}`);
  const base = { dev: evalCfg(current, "dev").pooled, val: evalCfg(current, "val").pooled };
  line(`(current) ${current.label}`, base.dev, base.val);
  let best = { cfg: current, dev: base.dev, val: base.val };
  const rows: unknown[] = [{ label: `(current) ${current.label}`, dev: base.dev, val: base.val }];
  for (const cand of candidates) {
    const dev = evalCfg(cand, "dev").pooled;
    const val = evalCfg(cand, "val").pooled;
    line(cand.label, dev, val);
    rows.push({ label: cand.label, dev, val });
    const pf = (p: Pooled) => p.profitFactor ?? 99;
    const ex = (p: Pooled) => p.expectancyPct ?? -99;
    // Adopt only when BOTH dev and val improve profit factor without giving up expectancy per trade.
    // (Cutting trade count alone must not look like an improvement.)
    const enough = dev.trades >= 60 && val.trades >= 30;
    const devBetter = pf(dev) > pf(best.dev) + 0.01 && ex(dev) >= ex(best.dev) - 0.05;
    const valNotWorse = pf(val) >= pf(best.val) - 0.02 && ex(val) >= ex(best.val) - 0.05;
    if (enough && devBetter && valNotWorse) best = { cfg: cand, dev, val };
  }
  console.log(`  -> adopted: ${best.cfg.label}`);
  log.push({ stage: name, adopted: best.cfg.label, rows });
  return best.cfg;
}

const mk = (label: string, over: Partial<AssetStrategy>, regime: "legacy" | "v2" = "legacy", consensus = false): Cfg => ({
  label,
  regime,
  consensus,
  strat: mkStrategy({ version: `lab-${label.replace(/\W+/g, "-")}`, ...over }),
});

// ---- References ------------------------------------------------------------------------------------------
const DESK_BUG = mk("DESK-BUG replica (always-enter, forced 1-bar exit, 12% stop, 10% giveback)", { entryMode: "always", forceExitAfterBars: 1, stopLossPct: 12, legacyGivebackPct: 10, confirmExitBars: 99 });
const BASE12 = mk("BASELINE 12% stop + 10% price giveback (intended desk design)", { stopLossPct: 12, legacyGivebackPct: 10 });

const PROMOTED: Cfg = { label: "EXISTING promoted candidate (SOL v4 params, as shipped)", regime: "legacy", consensus: true, strat: { ...CANDIDATE_STRATEGIES.SOL, exposurePct: 25 } };

console.log("=== References (dev | val)");
for (const c of [DESK_BUG, BASE12, PROMOTED]) line(c.label, evalCfg(c, "dev").pooled, evalCfg(c, "val").pooled);

// ---- Stage 1: stop-loss ----------------------------------------------------------------------------------
let cur = stage("S1 fixed stop-loss (1% / 2% / 3% vs 12%)", BASE12, [1, 2, 3, 5, 8].map((p) => mk(`stop ${p}% + 10% giveback`, { stopLossPct: p, legacyGivebackPct: 10 })));

// ---- Stage 2: trailing profit protection ----------------------------------------------------------------
const s2: Cfg[] = [];
for (const g of [5, 3]) s2.push(mk(`${cur.strat.stopLossPct}% stop + legacy giveback ${g}%`, { stopLossPct: cur.strat.stopLossPct, legacyGivebackPct: g }));
for (const arm of [2, 3, 4]) for (const gb of [35, 50, 65]) {
  s2.push(mk(`${cur.strat.stopLossPct}% stop + profit trail arm ${arm}x cost, give back ${gb}%`, { stopLossPct: cur.strat.stopLossPct, trailArmCostMultiple: arm, trailGivebackOfProfitPct: gb, legacyGivebackPct: 0 }));
}
cur = stage("S2 trailing protection (armed only after profit covers fees+slippage)", cur, s2);

// ---- Stage 2b: exit patience (trend-exit confirmation) and ATR trail (existing engine controls) ---------
const k2 = () => ({
  stopLossPct: cur.strat.stopLossPct,
  trailArmCostMultiple: cur.strat.trailArmCostMultiple,
  trailGivebackOfProfitPct: cur.strat.trailGivebackOfProfitPct,
  legacyGivebackPct: cur.strat.legacyGivebackPct,
});
const s2b: Cfg[] = [];
for (const cb of [6, 12, 24]) s2b.push(mk(`trend-exit confirm ${cb} bars`, { ...k2(), confirmExitBars: cb }));
for (const am of [3, 4]) for (const cb of [3, 12]) s2b.push(mk(`ATR trail ${am}x, trend confirm ${cb}`, { ...k2(), atrTrailMult: am, confirmExitBars: cb }));
cur = stage("S2b exit patience / ATR trail", cur, s2b);

// ---- Stage 3: volatility-adjusted stop -----------------------------------------------------------------
const keep = (over: Partial<AssetStrategy>) => ({
  confirmExitBars: cur.strat.confirmExitBars,
  atrTrailMult: cur.strat.atrTrailMult,
  stopLossPct: cur.strat.stopLossPct,
  trailArmCostMultiple: cur.strat.trailArmCostMultiple,
  trailGivebackOfProfitPct: cur.strat.trailGivebackOfProfitPct,
  legacyGivebackPct: cur.strat.legacyGivebackPct,
  ...over,
});
const s3: Cfg[] = [];
for (const m of [1, 1.5, 2, 3]) for (const hi of [4, 8]) s3.push(mk(`vol stop ${m}xATR clamp[1,${hi}]%`, keep({ volStopAtrMult: m, volStopMinPct: 1, volStopMaxPct: hi })));
cur = stage("S3 volatility-adjusted stop (per asset)", cur, s3);

// ---- Stage 4: expected return must beat round-trip cost ---------------------------------------------
const kept = () => ({
  confirmExitBars: cur.strat.confirmExitBars,
  atrTrailMult: cur.strat.atrTrailMult,
  stopLossPct: cur.strat.stopLossPct,
  volStopAtrMult: cur.strat.volStopAtrMult,
  volStopMinPct: cur.strat.volStopMinPct,
  volStopMaxPct: cur.strat.volStopMaxPct,
  trailArmCostMultiple: cur.strat.trailArmCostMultiple,
  trailGivebackOfProfitPct: cur.strat.trailGivebackOfProfitPct,
  legacyGivebackPct: cur.strat.legacyGivebackPct,
});
const s4: Cfg[] = [];
for (const em of [3, 5]) for (const mult of [1, 1.5, 2, 3]) s4.push(mk(`edge gate: ${em}xATR >= ${mult}x round-trip cost`, { ...kept(), edgeAtrMult: em, minEdgeMultiple: mult }));
cur = stage("S4 expected-return gate (must exceed fees + slippage)", cur, s4);

// ---- Stage 4b: entry confirmation (momentum / volume) -------------------------------------------------
const s4b: Cfg[] = [];
for (const mm of [0.01, 0.02]) s4b.push(mk(`entry needs momentum >= ${mm * 100}%`, { ...kept(), edgeAtrMult: cur.strat.edgeAtrMult, minEdgeMultiple: cur.strat.minEdgeMultiple, minMomentumPct: mm }));
for (const vr of [1.0, 1.25]) s4b.push(mk(`entry needs volume ratio >= ${vr}`, { ...kept(), edgeAtrMult: cur.strat.edgeAtrMult, minEdgeMultiple: cur.strat.minEdgeMultiple, minVolumeRatio: vr }));
s4b.push(mk(`momentum >= 1% and volume >= 1.0`, { ...kept(), edgeAtrMult: cur.strat.edgeAtrMult, minEdgeMultiple: cur.strat.minEdgeMultiple, minMomentumPct: 0.01, minVolumeRatio: 1.0 }));
cur = stage("S4b entry confirmation", cur, s4b);

// ---- Stage 5: regime classifier + regime gating --------------------------------------------------------
const k5 = () => ({ ...kept(), edgeAtrMult: cur.strat.edgeAtrMult, minEdgeMultiple: cur.strat.minEdgeMultiple, minMomentumPct: cur.strat.minMomentumPct, minVolumeRatio: cur.strat.minVolumeRatio });
const s5: Cfg[] = [
  mk("legacy regime, sideways entries off", { ...k5(), allowSidewaysEntries: false }, "legacy"),
  mk("v2 regime, all entries (bear off)", { ...k5() }, "v2"),
  mk("v2 regime, volatile entries off", { ...k5(), allowVolatileEntries: false }, "v2"),
  mk("v2 regime, sideways entries off", { ...k5(), allowSidewaysEntries: false }, "v2"),
  mk("v2 regime, sideways+volatile off (bull only)", { ...k5(), allowSidewaysEntries: false, allowVolatileEntries: false }, "v2"),
];
cur = stage("S5 regime classification + gating", cur, s5);

// ---- Stage 6: anti-churn ------------------------------------------------------------------------------
const k6 = () => ({ ...k5(), allowSidewaysEntries: cur.strat.allowSidewaysEntries, allowVolatileEntries: cur.strat.allowVolatileEntries });
const s6: Cfg[] = [];
for (const cd of [3, 6, 12, 24]) for (const cs of [0, 12]) s6.push(mk(`cooldown ${cd} bars (+${cs} after stop)`, { ...k6(), cooldownBars: cd, cooldownAfterStopBars: cs }, cur.regime));
for (const mh of [3, 6]) s6.push(mk(`min hold ${mh} bars before soft exits`, { ...k6(), minHoldBars: mh }, cur.regime));
cur = stage("S6 anti-churn (entries wait; stops and emergency exits never delayed)", cur, s6);

// ---- Stage 7: specialist weighting ---------------------------------------------------------------------
const k7 = () => ({ ...k6(), cooldownBars: cur.strat.cooldownBars, cooldownAfterStopBars: cur.strat.cooldownAfterStopBars, minHoldBars: cur.strat.minHoldBars });
const s7: Cfg[] = [
  mk("consensus ON, assumed accuracy priors", { ...k7(), specialistWeighting: "assumed" }, cur.regime, true),
  mk("consensus ON, verified weights", { ...k7(), specialistWeighting: "verified" }, cur.regime, true),
];
cur = stage("S7 specialist consensus (assumed vs verified weighting)", cur, s7);

// ---- Stage 8: combine trailing profit protection with the gates/anti-churn (order-independent check) --
const k8 = () => ({
  confirmExitBars: cur.strat.confirmExitBars,
  atrTrailMult: cur.strat.atrTrailMult,
  stopLossPct: cur.strat.stopLossPct,
  edgeAtrMult: cur.strat.edgeAtrMult,
  minEdgeMultiple: cur.strat.minEdgeMultiple,
  minMomentumPct: cur.strat.minMomentumPct,
  minVolumeRatio: cur.strat.minVolumeRatio,
  allowSidewaysEntries: cur.strat.allowSidewaysEntries,
  allowVolatileEntries: cur.strat.allowVolatileEntries,
  legacyGivebackPct: cur.strat.legacyGivebackPct,
});
const s8: Cfg[] = [];
for (const cd of [24, 48, 72]) for (const [arm, gb] of [[0, 0], [2, 35], [3, 35], [4, 35], [3, 50]] as const) {
  s8.push(mk(`stack + cooldown ${cd}, ${arm ? `profit trail arm ${arm}x give back ${gb}%` : "no profit trail"}`, { ...k8(), cooldownBars: cd, trailArmCostMultiple: arm || undefined, trailGivebackOfProfitPct: arm ? gb : undefined, legacyGivebackPct: arm ? 0 : cur.strat.legacyGivebackPct }, cur.regime));
}
cur = stage("S8 combined: profit trail x cooldown (with gates)", cur, s8);

// ---- Stage 9: stop-loss retest inside the final stack (1% / 2% / 3% vs 12%, and volatility-adjusted) ---
const k9 = () => ({ ...k8(), cooldownBars: cur.strat.cooldownBars, trailArmCostMultiple: cur.strat.trailArmCostMultiple, trailGivebackOfProfitPct: cur.strat.trailGivebackOfProfitPct, legacyGivebackPct: cur.strat.legacyGivebackPct });
const s9: Cfg[] = [];
for (const p of [1, 2, 3, 5]) s9.push(mk(`final stack, fixed stop ${p}%`, { ...k9(), stopLossPct: p }, cur.regime));
for (const m of [2, 3]) s9.push(mk(`final stack, vol stop ${m}xATR [1,8]%`, { ...k9(), volStopAtrMult: m, volStopMinPct: 1, volStopMaxPct: 8 }, cur.regime));
cur = stage("S9 stop-loss retest inside the final stack", cur, s9);

// ---- Final: holdout, run once -------------------------------------------------------------------------
console.log("\n=== FINAL (unseen holdout, run once)");
// Pre-declared before the holdout run: the win-rate-priority alternate is the profit-trail variant with the best
// validation PF inside the chosen cooldown (stage S8: arm 4x cost, give back 35%). It is reported, not selected.
const ALT: Cfg = { ...cur, label: "ALT (win-rate priority): final stack + profit trail arm 4x cost, give back 35%", strat: { ...cur.strat, version: "lab-alt-trail", trailArmCostMultiple: 4, trailGivebackOfProfitPct: 35, legacyGivebackPct: 0 } };
const finals: Cfg[] = [DESK_BUG, BASE12, PROMOTED, cur, ALT];
const holdout: Record<string, unknown> = {};
for (const c of finals) {
  const r = evalCfg(c, "holdout");
  const p = r.pooled;
  console.log(`${c.label}\n   n=${p.trades} WR ${f(p.winRate, 1)}% exp ${f(p.expectancyPct, 3)}% PF ${f(p.profitFactor)} meanRet ${f(p.meanReturnPct, 2)}% meanDD ${f(p.meanMaxDdPct, 2)}% avgW ${f(p.avgWinPct)}% avgL ${f(p.avgLossPct)}% exits ${JSON.stringify(p.exits)}`);
  holdout[c.label] = { pooled: p, perAsset: r.rows.map((x) => ({ asset: x.asset, trades: x.stats.executed, winRate: x.stats.winRate, returnPct: x.stats.returnPct, maxDrawdownPct: x.stats.maxDrawdownPct, profitFactor: x.stats.profitFactor, avgWinPct: x.stats.avgWinPct, avgLossPct: x.stats.avgLossPct, fees: x.stats.feesPaid, slippage: x.stats.slippagePaid })) };
}
const ledgerFor = (c: Cfg) => {
  const r = evalCfg(c, "holdout");
  return r.rows.flatMap((x) => x.stats.trades.map((t) => ({ asset: x.asset, ...t })));
};
const exitsLedger = ledgerFor(cur);
writeFileSync(join(OUT, "HOLDOUT_TRADE_EXITS_BASELINE12.json"), JSON.stringify(ledgerFor(BASE12)));
writeFileSync(join(OUT, "HOLDOUT_TRADE_EXITS_ALT_PROFIT_TRAIL.json"), JSON.stringify(ledgerFor(ALT)));
// ---- Report-only context (never used for selection) ----
const bh: Record<string, Record<string, number>> = {};
for (const d of legacyData) { bh[d.sym] = {}; for (const seg of d.segs) bh[d.sym]![seg.name] = Number((((d.candles[seg.to - 1]!.c / d.candles[seg.from]!.c) - 1) * 100).toFixed(2)); }
console.log("\nBuy & hold % by segment (context):");
for (const [k, v] of Object.entries(bh)) console.log(`  ${k.padEnd(5)} dev ${v.dev} | val ${v.val} | holdout ${v.holdout}`);
const sens: Record<string, unknown> = {};
for (const [name, fee, slip] of [["repo cost model (fee 0.25%/side + slip 0.10%)", 0.0025, 0.001], ["lower-cost venue (fee 0.10%/side + slip 0.05%)", 0.001, 0.0005], ["very low cost (fee 0.05%/side + slip 0.02%)", 0.0005, 0.0002]] as const) {
  for (const c of [BASE12, cur]) {
    const r = evalCfg({ ...c, strat: { ...c.strat, feeRate: fee, slippageRate: slip } }, "holdout").pooled;
    console.log(`  sensitivity [${name}] ${c === cur ? "FINAL" : "BASE12"}: n=${r.trades} WR ${f(r.winRate, 1)}% exp ${f(r.expectancyPct, 3)}% PF ${f(r.profitFactor)} meanRet ${f(r.meanReturnPct, 2)}% DD ${f(r.meanMaxDdPct, 2)}%`);
    sens[`${name} | ${c === cur ? "FINAL" : "BASE12"}`] = r;
  }
}
writeFileSync(join(OUT, "STUDY_RESULTS.json"), JSON.stringify({ generatedAt: new Date().toISOString(), buyAndHoldPct: bh, costSensitivityHoldout: sens, selected: { label: cur.label, regime: cur.regime, consensus: cur.consensus ?? false, strategy: cur.strat }, stages: log, holdout }, null, 2));
writeFileSync(join(OUT, "HOLDOUT_TRADE_EXITS.json"), JSON.stringify(exitsLedger));
console.log(`\nSelected: ${cur.label} [regime=${cur.regime}]`);
