/**
 * Walk-forward and out-of-sample validation.
 * Candidate strategies promote only when OOS beats baseline without overfitting flags.
 */
import { baselineStrategyFor, evaluateImprovedPaper, type EngineStats } from "./engine.js";
import { learnFromEngineStats } from "./journalLearner.js";
import type { AssetStrategy, Candle } from "./strategies.js";

export type WalkForwardFold = {
  fold: number;
  trainStart: number;
  trainEnd: number;
  testStart: number;
  testEnd: number;
  train: EngineStats;
  test: EngineStats;
  baselineTest: EngineStats;
};

export type WalkForwardReport = {
  asset: string;
  folds: WalkForwardFold[];
  oos: {
    executed: number;
    wins: number;
    winRate: number | null;
    returnPct: number;
    maxDrawdownPct: number;
    profitFactor: number | null;
    riskReward: number | null;
    rejected: number;
    opportunities: number;
  };
  baselineOos: {
    executed: number;
    wins: number;
    winRate: number | null;
    returnPct: number;
    maxDrawdownPct: number;
  };
  promote: boolean;
  promoteReasons: string[];
  rejectReasons: string[];
  overfittingFlags: string[];
};

function aggregate(rows: EngineStats[]) {
  const executed = rows.reduce((s, r) => s + r.executed, 0);
  const wins = rows.reduce((s, r) => s + r.wins, 0);
  const rejected = rows.reduce((s, r) => s + r.rejected, 0);
  const opportunities = rows.reduce((s, r) => s + r.opportunities, 0);
  const returnPct = rows.reduce((s, r) => s + r.returnPct, 0);
  const maxDrawdownPct = rows.reduce((m, r) => Math.max(m, r.maxDrawdownPct), 0);
  const grossWin = rows.reduce((s, r) => s + (r.avgWinPct ?? 0) * r.wins, 0);
  const grossLoss = rows.reduce((s, r) => s + (r.avgLossPct ?? 0) * r.losses, 0);
  const avgWin = wins ? grossWin / wins : null;
  const losses = rows.reduce((s, r) => s + r.losses, 0);
  const avgLoss = losses ? grossLoss / losses : null;
  return {
    executed,
    wins,
    winRate: executed ? Number(((wins / executed) * 100).toFixed(2)) : null,
    returnPct: Number(returnPct.toFixed(4)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(4)),
    profitFactor: grossLoss > 0 ? Number((grossWin / grossLoss).toFixed(4)) : wins ? null : 0,
    riskReward: avgWin != null && avgLoss != null && avgLoss > 0 ? Number((avgWin / avgLoss).toFixed(4)) : null,
    rejected,
    opportunities,
  };
}

/**
 * Anchored walk-forward: expanding train window, fixed test window.
 * Default: 5 folds, train min 40% of series, test 12% each.
 */
export function runWalkForward(
  candles: Candle[],
  candidate: AssetStrategy,
  opts?: { folds?: number; trainFraction?: number; testFraction?: number },
): WalkForwardReport {
  const foldsN = opts?.folds ?? 5;
  const trainFraction = opts?.trainFraction ?? 0.4;
  const testFraction = opts?.testFraction ?? 0.12;
  const n = candles.length;
  const trainMin = Math.floor(n * trainFraction);
  const testSize = Math.max(50, Math.floor(n * testFraction));
  const folds: WalkForwardFold[] = [];
  const baseline = baselineStrategyFor(candidate.asset);

  for (let fold = 0; fold < foldsN; fold += 1) {
    const testStart = trainMin + fold * testSize;
    const testEnd = Math.min(n, testStart + testSize);
    if (testEnd - testStart < 40) break;
    const trainEnd = testStart;
    const trainStart = 0;
    // Include a warmup lookback into train for indicator continuity on test segment.
    const lookback = Math.max(candidate.trendWindow, 60);
    const trainSlice = candles.slice(trainStart, trainEnd);
    const testSlice = candles.slice(Math.max(0, testStart - lookback), testEnd);
    // Train first; seed OOS with specialist weights only (regime blocks re-learn online in OOS).
    const train = evaluateImprovedPaper(trainSlice, candidate, { learnOnline: true });
    const trainLesson = learnFromEngineStats(train);
    const seededLesson = {
      ...trainLesson,
      blockedRegimes: [] as string[],
      preferredRegimes: trainLesson.preferredRegimes,
    };
    const test = evaluateImprovedPaper(testSlice, candidate, {
      learnOnline: true,
      lesson: seededLesson,
      accuracy: trainLesson.specialistAccuracy,
    });
    const baselineTest = evaluateImprovedPaper(testSlice, baseline, { useConsensus: false, learnOnline: false });
    folds.push({
      fold,
      trainStart,
      trainEnd,
      testStart,
      testEnd,
      train,
      test,
      baselineTest,
    });
  }

  const oos = aggregate(folds.map((f) => f.test));
  const baselineOosAgg = aggregate(folds.map((f) => f.baselineTest));
  const overfittingFlags: string[] = [];
  const promoteReasons: string[] = [];
  const rejectReasons: string[] = [];

  for (const fold of folds) {
    if (
      fold.train.winRate != null &&
      fold.test.winRate != null &&
      fold.train.winRate - fold.test.winRate >= 25
    ) {
      overfittingFlags.push(`fold_${fold.fold}_train_oos_gap_${(fold.train.winRate - fold.test.winRate).toFixed(1)}`);
    }
  }

  if (oos.executed < 10) rejectReasons.push("insufficient_oos_trades");
  if (oos.winRate == null) rejectReasons.push("no_oos_win_rate");
  if (oos.returnPct <= 0) rejectReasons.push("oos_not_profitable");
  if (baselineOosAgg.winRate != null && oos.winRate != null && oos.winRate < baselineOosAgg.winRate) {
    rejectReasons.push("oos_win_rate_below_baseline");
  }
  if (oos.returnPct <= baselineOosAgg.returnPct) rejectReasons.push("oos_return_not_above_baseline");
  if (overfittingFlags.length >= 2) rejectReasons.push("overfitting_flags");

  if (oos.winRate != null && oos.winRate >= (baselineOosAgg.winRate ?? 0) && oos.returnPct > baselineOosAgg.returnPct) {
    promoteReasons.push("oos_beats_baseline_on_win_rate_and_return");
  }
  if (oos.profitFactor != null && oos.profitFactor >= 1.2) promoteReasons.push("profit_factor_ge_1.2");
  if (oos.maxDrawdownPct <= baselineOosAgg.maxDrawdownPct) promoteReasons.push("drawdown_not_worse_than_baseline");

  const promote =
    rejectReasons.length === 0 &&
    promoteReasons.includes("oos_beats_baseline_on_win_rate_and_return") &&
    oos.executed >= 10;

  return {
    asset: candidate.asset,
    folds,
    oos,
    baselineOos: {
      executed: baselineOosAgg.executed,
      wins: baselineOosAgg.wins,
      winRate: baselineOosAgg.winRate,
      returnPct: baselineOosAgg.returnPct,
      maxDrawdownPct: baselineOosAgg.maxDrawdownPct,
    },
    promote,
    promoteReasons,
    rejectReasons,
    overfittingFlags,
  };
}
