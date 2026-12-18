/**
 * Alexis 12-Asset Adjustment & Walk-Forward Study (Paper-Only, Strictly Causal).
 *
 * Tests all 5 requested owner adjustments:
 *   1. Tighter hard stop (4-6%), volatility-adjusted ATR stop (4-6%), and dynamic breakeven stop
 *   2. Lower net-profit trail arming (+4-6% net) and % open-profit trail retention (no upside cap)
 *   3. Causal walk-forward asset re-weighting / cutting consistently negative assets (computed on Train only!)
 *   4. Improved entry filters (trend + volatility regime + ATR floor + higher-TF + volume confluence)
 *   5. Fixed-fractional / volatility-targeted position sizing (always <= 50% Aegis hard cap)
 *
 * Never enables live trading. Never uses future bars or holdout PnL to select weights.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { evaluateImprovedPaper } from "../../lib/server/alexis/performance/engine.js";
import { computeMarketFeatures } from "../../lib/server/alexis/performance/marketFeatures.js";
import { FEATURE_PARAMS, VALIDATED_RISK_STACK } from "../../lib/server/alexis/performance/riskGuard.js";
import type { AssetStrategy, Candle } from "../../lib/server/alexis/performance/strategies.js";
import { HARD_MAX_EXPOSURE_PCT } from "../../lib/server/alexis/riskEngine.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../..");
const LAB_ROOT = resolve(REPO, "docs/testing-reports/alexis-risk-opt-20261216");
const OUT_DIR = resolve(REPO, "docs/testing-reports/alexis-risk-opt-20261216");

const ALL_12_ASSETS = ["BONK", "BTC", "ETH", "SOL", "UNI", "DOT", "LINK", "AVAX", "ADA", "DOGE", "LTC", "XRP"] as const;
const OOS_2025_ASSETS = ["SOL", "BTC", "ETH"] as const;
const INITIAL_BOOK_USD = 1000;

function loadBars(folder: string, asset: string): Candle[] {
  const manifest = JSON.parse(readFileSync(resolve(LAB_ROOT, folder, "_manifest.json"), "utf8"));
  const fetchedAt = Date.parse(manifest.fetchedAt);
  const raw = JSON.parse(readFileSync(resolve(LAB_ROOT, folder, `${asset}.json`), "utf8")) as Candle[];
  return raw.filter((b) => (b.t + 3600) * 1000 <= fetchedAt);
}

type Variant = {
  id: string;
  label: string;
  overrides: Partial<AssetStrategy>;
  useWalkForwardWeights?: boolean;
  /** Keep unallocated weight from dropped assets safely in cash reserve rather than concentrating into 1 coin. */
  reserveDroppedCapital?: boolean;
};

const VARIANTS: Variant[] = [
  {
    id: "V0_CONTROL_12_STOP",
    label: "Control: 12% stop, 25% flat size, legacy 10% giveback, 14/48 SMA, sideways ON",
    overrides: {
      stopLossPct: 12,
      exposurePct: 25,
      netTrailArmPct: 15, // mirrors high +15% trail trigger rarely reached
      netTrailRetain: 0.6,
    },
  },
  {
    id: "V1_FORWARD_8_STOP_5_TRAIL",
    label: "Forward trial: 8% stop + 5%/60% net trail, 25% flat size",
    overrides: {
      stopLossPct: 8,
      exposurePct: 25,
      netTrailArmPct: 5,
      netTrailRetain: 0.6,
    },
  },
  {
    id: "V2_HARD_STOP_5PCT",
    label: "1) Tighter 5% hard stop + 5%/60% net trail",
    overrides: {
      stopLossPct: 5,
      exposurePct: 25,
      netTrailArmPct: 5,
      netTrailRetain: 0.6,
    },
  },
  {
    id: "V3_ATR_VOL_STOP_4_6",
    label: "1b) Volatility-adjusted ATR stop (2.2x ATR clamped 4-6%) + 4.5%/65% net trail",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      exposurePct: 25,
      netTrailArmPct: 4.5,
      netTrailRetain: 0.65,
    },
  },
  {
    id: "V4_DYNAMIC_BE_TRAIL_4PCT",
    label: "1+2) Dynamic stop (ATR 4-6%, BE at +2.5% net) + lower trail (+4% net, 65% retain)",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      exposurePct: 25,
    },
  },
  {
    id: "V5_REGIME_CONFLUENCE",
    label: "1+2+4) V4 + Bull-only regime, higher-TF 4x trend, min ATR 0.8%, vol >=1.2x, 4x edge, no fast-SMA whipsaw",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      disableTrendExit: true,
      cooldownBars: 48,
      exposurePct: 25,
    },
  },
  {
    id: "V6_VOL_TARGET_SIZING",
    label: "1+2+4+5) V5 + Fixed-fractional (1.2% risk/trade) & vol-targeted sizing (5%-40%, <=50% Aegis)",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      disableTrendExit: true,
      cooldownBars: 48,
      exposurePct: 40,
      riskPerTradePct: 1.2,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    },
  },
  {
    id: "V7_FULL_CAUSAL_REWEIGHT",
    label: "ALL 5) V6 + Causal Walk-Forward Asset Weighting (weights derived ONLY from Train window)",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      disableTrendExit: true,
      cooldownBars: 48,
      exposurePct: 40,
      riskPerTradePct: 1.2,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    },
    useWalkForwardWeights: true,
  },
  {
    id: "V8_V4_PLUS_REGIME_KEEP_TREND",
    label: "1+2+4 FIXED) V4 dynamic stop/trail + Regime/Higher-TF/ATR confluence WITH trend exit KEPT ON",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      confirmExitBars: 4,
      disableTrendExit: false,
      cooldownBars: 48,
      exposurePct: 25,
    },
  },
  {
    id: "V9_V8_PLUS_VOL_SIZING",
    label: "1+2+4+5 FIXED) V8 + Fixed-fractional (0.8% risk/trade) & vol-targeted sizing (5%-30%, <=50% Aegis)",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      confirmExitBars: 4,
      disableTrendExit: false,
      cooldownBars: 48,
      exposurePct: 30,
      riskPerTradePct: 0.8,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    },
  },
  {
    id: "V10_ALL5_RESERVE_SAFE",
    label: "ALL 5 SAFE) V9 + Causal Train-only asset filter (max 25%/asset, dropped coins stay in cash reserve)",
    overrides: {
      stopLossPct: 6,
      volStopAtrMult: 2.2,
      volStopMinPct: 4,
      volStopMaxPct: 6,
      breakevenArmPct: 2.5,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 4,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      confirmExitBars: 4,
      disableTrendExit: false,
      cooldownBars: 48,
      exposurePct: 30,
      riskPerTradePct: 0.8,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    },
    useWalkForwardWeights: true,
    reserveDroppedCapital: true,
  },
  {
    id: "V11_TIGHT_4_5_STOP_CONFLUENCE",
    label: "ALL 5 TIGHT) ATR 4-5% stop, BE +2% net, trail +3.5%/65% + Regime confluence + Vol sizing + Reserve-safe weights",
    overrides: {
      stopLossPct: 5,
      volStopAtrMult: 2.0,
      volStopMinPct: 4,
      volStopMaxPct: 5,
      breakevenArmPct: 2.0,
      breakevenFloorPct: 0.2,
      netTrailArmPct: 3.5,
      netTrailRetain: 0.65,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      higherTfBars: 4,
      minAtrPct: 0.008,
      maxAtrPct: 0.06,
      minVolumeRatio: 1.2,
      minMomentumPct: 0.015,
      minEdgeMultiple: 4,
      confirmExitBars: 4,
      disableTrendExit: false,
      cooldownBars: 48,
      exposurePct: 30,
      riskPerTradePct: 0.8,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    },
    useWalkForwardWeights: true,
    reserveDroppedCapital: true,
  },
];

type AssetMetrics = {
  asset: string;
  weight: number;
  trades: number;
  wins: number;
  losses: number;
  winRatePct: number | null;
  netUsd: number;
  feesUsd: number;
  profitFactor: number | null;
  expectancyUsd: number | null;
  maxDrawdownPct: number;
  avgWinUsd: number | null;
  avgLossUsd: number | null;
  exitReasons: Record<string, number>;
};

function runPortfolioWindow(
  seriesList: Array<{ asset: string; bars: Candle[] }>,
  variant: Variant,
  startFrac: number,
  endFrac: number,
  weights: Record<string, number>,
) {
  const stratBase: AssetStrategy = { ...VALIDATED_RISK_STACK, ...variant.overrides };
  if (stratBase.exposurePct > HARD_MAX_EXPOSURE_PCT) {
    throw new Error(`Variant ${variant.id} exposure ${stratBase.exposurePct}% > Aegis hard cap ${HARD_MAX_EXPOSURE_PCT}%`);
  }

  const totalWeight = seriesList.reduce((s, x) => s + (weights[x.asset] ?? 0), 0);
  const perAsset: AssetMetrics[] = [];
  let sumNet = 0;
  let sumFees = 0;
  let sumWins = 0;
  let sumLosses = 0;
  let sumGainsUsd = 0;
  let sumLostUsd = 0;
  let maxPortDd = 0;

  // Build aligned hourly realized portfolio equity curve (approximated by index length of first series)
  const refLen = seriesList[0]!.bars.length;
  const startIdx = Math.max(240, Math.floor(refLen * startFrac));
  const endIdx = Math.floor(refLen * endFrac);
  const realizedByBar = new Float64Array(endIdx);

  for (const { asset, bars } of seriesList) {
    const w = variant.reserveDroppedCapital
      ? Math.min(0.25, Math.max(0, weights[asset] ?? 0))
      : totalWeight > 0
        ? (weights[asset] ?? 0) / totalWeight
        : 0;
    const bookUsd = INITIAL_BOOK_USD * w;
    if (bookUsd <= 1e-6) {
      perAsset.push({
        asset, weight: 0, trades: 0, wins: 0, losses: 0, winRatePct: null,
        netUsd: 0, feesUsd: 0, profitFactor: null, expectancyUsd: null,
        maxDrawdownPct: 0, avgWinUsd: null, avgLossUsd: null, exitReasons: {},
      });
      continue;
    }

    const slice = bars.slice(0, Math.min(endIdx, bars.length));
    const tradeFrom = Math.min(startIdx, slice.length - 1);
    const featParams = {
      ...FEATURE_PARAMS,
      fastWindow: stratBase.fastWindow,
      trendWindow: stratBase.trendWindow,
      momentumWindow: stratBase.momentumWindow,
      atrWindow: stratBase.atrWindow,
      volumeWindow: stratBase.volumeWindow,
      higherTfBars: stratBase.higherTfBars,
    };
    const features = slice.map((_, i) => computeMarketFeatures(slice.slice(Math.max(0, i - 400), i), featParams));
    const stats = evaluateImprovedPaper(
      slice,
      { ...stratBase, asset: asset as AssetStrategy["asset"] },
      {
        tradeFrom,
        learnOnline: false,
        useConsensus: false,
        deskReplay: "guard",
        featuresAt: (i) => features[i] ?? null,
      },
    );

    let netUsd = 0;
    let feesUsd = 0;
    let gains = 0;
    let lost = 0;
    let wins = 0;
    let losses = 0;
    const exitReasons: Record<string, number> = {};

    for (const t of stats.trades) {
      const tradeNet = bookUsd * (t.netBookChange ?? 0);
      const tradeFees = bookUsd * (t.bookFees ?? 0);
      netUsd += tradeNet;
      feesUsd += tradeFees;
      if (t.exitIndex < realizedByBar.length) realizedByBar[t.exitIndex] += tradeNet;
      if (tradeNet > 0) {
        wins += 1;
        gains += tradeNet;
      } else {
        losses += 1;
        lost += -tradeNet;
      }
      exitReasons[t.exitReason] = (exitReasons[t.exitReason] ?? 0) + 1;
    }

    sumNet += netUsd;
    sumFees += feesUsd;
    sumWins += wins;
    sumLosses += losses;
    sumGainsUsd += gains;
    sumLostUsd += lost;

    const trades = wins + losses;
    perAsset.push({
      asset,
      weight: Number((w * 100).toFixed(1)),
      trades,
      wins,
      losses,
      winRatePct: trades ? Number(((wins / trades) * 100).toFixed(2)) : null,
      netUsd: Number(netUsd.toFixed(2)),
      feesUsd: Number(feesUsd.toFixed(2)),
      profitFactor: lost > 0 ? Number((gains / lost).toFixed(3)) : gains > 0 ? Infinity : null,
      expectancyUsd: trades ? Number((netUsd / trades).toFixed(3)) : null,
      maxDrawdownPct: Number(stats.maxDrawdownPct.toFixed(2)),
      avgWinUsd: wins ? Number((gains / wins).toFixed(2)) : null,
      avgLossUsd: losses ? Number((-lost / losses).toFixed(2)) : null,
      exitReasons,
    });
  }

  let eq = INITIAL_BOOK_USD;
  let peak = INITIAL_BOOK_USD;
  for (let i = startIdx; i < realizedByBar.length; i += 1) {
    eq += realizedByBar[i]!;
    if (eq > peak) peak = eq;
    const dd = peak > 0 ? ((peak - eq) / peak) * 100 : 0;
    if (dd > maxPortDd) maxPortDd = dd;
  }

  const trades = sumWins + sumLosses;
  return {
    trades,
    wins: sumWins,
    losses: sumLosses,
    winRatePct: trades ? Number(((sumWins / trades) * 100).toFixed(2)) : null,
    netUsd: Number(sumNet.toFixed(2)),
    netReturnPct: Number(((sumNet / INITIAL_BOOK_USD) * 100).toFixed(2)),
    feesUsd: Number(sumFees.toFixed(2)),
    profitFactor: sumLostUsd > 0 ? Number((sumGainsUsd / sumLostUsd).toFixed(3)) : sumGainsUsd > 0 ? Infinity : null,
    expectancyUsd: trades ? Number((sumNet / trades).toFixed(3)) : null,
    avgWinUsd: sumWins ? Number((sumGainsUsd / sumWins).toFixed(2)) : null,
    avgLossUsd: sumLosses ? Number((-sumLostUsd / sumLosses).toFixed(2)) : null,
    maxRealizedDrawdownPct: Number(maxPortDd.toFixed(2)),
    perAsset: perAsset.sort((a, b) => b.netUsd - a.netUsd),
  };
}

/**
 * Strictly causal asset weight derivation from Train-window closed outcomes ONLY.
 * Assets with negative expectancy are dropped (weight 0); flat/slightly-negative get tiny probe or 0;
 * positive-expectancy assets are weighted proportionally to risk-adjusted PF/expectancy, capped at 50% single-asset share.
 */
function deriveCausalWeights(trainPerAsset: AssetMetrics[]): Record<string, number> {
  const raw: Record<string, number> = {};
  let sum = 0;
  for (const a of trainPerAsset) {
    // Only allocate to assets with non-negative expectancy (or PF >= 0.95 with >= 2 trades)
    if (a.trades >= 2 && a.netUsd > 0) {
      const score = Math.max(0.1, (a.profitFactor && Number.isFinite(a.profitFactor) ? a.profitFactor : 2.0) * Math.sqrt(a.trades));
      raw[a.asset] = score;
      sum += score;
    } else if (a.trades === 0) {
      // No train trades observed: tiny neutral probe weight so we don't blindly zero an untested coin
      raw[a.asset] = 0.25;
      sum += 0.25;
    } else {
      raw[a.asset] = 0;
    }
  }
  if (sum <= 0) {
    // Fallback: keep top 3 least-negative assets (defensive preservation)
    const top3 = [...trainPerAsset].sort((a, b) => b.netUsd - a.netUsd).slice(0, 3);
    for (const a of trainPerAsset) raw[a.asset] = top3.some((x) => x.asset === a.asset) ? 1 : 0;
  }
  // Cap any single asset at 50% of portfolio weight
  const total = Object.values(raw).reduce((s, v) => s + v, 0);
  if (total > 0) {
    for (const k of Object.keys(raw)) raw[k] = Math.min(0.5, raw[k]! / total);
  }
  return raw;
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const series12 = ALL_12_ASSETS.map((asset) => ({ asset, bars: loadBars("data", asset) }));
  const series2025 = OOS_2025_ASSETS.map((asset) => ({ asset, bars: loadBars("entry-2025", asset) }));
  const equal12 = Object.fromEntries(ALL_12_ASSETS.map((a) => [a, 1]));
  const equal3 = Object.fromEntries(OOS_2025_ASSETS.map((a) => [a, 1]));

  const summaryRows = [];
  let causalWeightsUsed: Record<string, number> = equal12;

  for (const v of VARIANTS) {
    const train = runPortfolioWindow(series12, v, 0.0, 0.5, equal12);
    const activeWeights = v.useWalkForwardWeights ? deriveCausalWeights(train.perAsset) : equal12;
    if (v.useWalkForwardWeights) causalWeightsUsed = activeWeights;
    const val = runPortfolioWindow(series12, v, 0.5, 0.75, activeWeights);
    const holdout = runPortfolioWindow(series12, v, 0.75, 1.0, activeWeights);
    const full12 = runPortfolioWindow(series12, v, 0.0, 1.0, activeWeights);
    const oos2025 = runPortfolioWindow(series2025, v, 0.0, 1.0, equal3);

    summaryRows.push({
      id: v.id,
      label: v.label,
      weights: activeWeights,
      train,
      val,
      holdout,
      full12,
      oos2025,
    });
  }

  const outPath = resolve(OUT_DIR, "ADJUST_ALEXIS_12ASSET_STUDY.json");
  writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), causalWeightsUsed, summaryRows }, null, 2));

  console.log("=== 12-ASSET ALEXIS ADJUSTMENT STUDY (HOLDOUT = FINAL 25% UNSEEN | VAL = 50-75% | OOS2025 = SOL/BTC/ETH) ===");
  for (const r of summaryRows) {
    const f = (m: typeof r.holdout) =>
      `${String(m.trades).padStart(3)} tr | WR ${String(m.winRatePct ?? "n/a").padStart(6)}% | Net $${String(m.netUsd).padStart(7)} | PF ${String(m.profitFactor ?? "n/a").padStart(5)} | DD ${String(m.maxRealizedDrawdownPct).padStart(5)}% | Fees $${String(m.feesUsd).padStart(5)}`;
    console.log(`\n[${r.id}] ${r.label}`);
    console.log(`  TRAIN (0-50%)  : ${f(r.train)}`);
    console.log(`  VAL   (50-75%) : ${f(r.val)}`);
    console.log(`  HOLDOUT(75-100): ${f(r.holdout)}`);
    console.log(`  2025 OOS (3c)  : ${f(r.oos2025)}`);
  }

  console.log("\n=== PER-ASSET BREAKDOWN ON V0 CONTROL vs V9 vs V10 (UNSEEN HOLDOUT 75-100%) ===");
  const v0 = summaryRows[0]!.holdout.perAsset;
  const v9 = summaryRows[9]!.holdout.perAsset;
  const v10 = summaryRows[10]!.holdout.perAsset;
  console.log("CAUSAL TRAIN-ONLY WEIGHTS (V10):", JSON.stringify(summaryRows[10]!.weights));
  console.log("V0 CONTROL HOLDOUT PER ASSET:");
  for (const a of v0) console.log(`  ${a.asset.padEnd(5)} | w=${String(a.weight).padStart(4)}% | tr=${String(a.trades).padStart(2)} | WR=${String(a.winRatePct ?? "n/a").padStart(6)}% | Net=$${String(a.netUsd).padStart(7)} | PF=${String(a.profitFactor ?? "n/a").padStart(5)} | avgW=$${a.avgWinUsd ?? "n/a"} | avgL=$${a.avgLossUsd ?? "n/a"}`);
  console.log("V9 (V4 + REGIME + VOL SIZING, EQUAL WEIGHT) HOLDOUT PER ASSET:");
  for (const a of v9) console.log(`  ${a.asset.padEnd(5)} | w=${String(a.weight).padStart(4)}% | tr=${String(a.trades).padStart(2)} | WR=${String(a.winRatePct ?? "n/a").padStart(6)}% | Net=$${String(a.netUsd).padStart(7)} | PF=${String(a.profitFactor ?? "n/a").padStart(5)} | avgW=$${a.avgWinUsd ?? "n/a"} | avgL=$${a.avgLossUsd ?? "n/a"}`);
  console.log("V10 (ALL 5 IMPROVEMENTS, RESERVE-SAFE CAUSAL WEIGHTS) HOLDOUT PER ASSET:");
  for (const a of v10) console.log(`  ${a.asset.padEnd(5)} | w=${String(a.weight).padStart(4)}% | tr=${String(a.trades).padStart(2)} | WR=${String(a.winRatePct ?? "n/a").padStart(6)}% | Net=$${String(a.netUsd).padStart(7)} | PF=${String(a.profitFactor ?? "n/a").padStart(5)} | avgW=$${a.avgWinUsd ?? "n/a"} | avgL=$${a.avgLossUsd ?? "n/a"}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
