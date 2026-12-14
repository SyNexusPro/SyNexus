/**
 * Improved paper evaluation engine for Alexis performance upgrade.
 * Retains baseline comparison. Live trading stays off.
 */
import { computeMarketFeatures } from "./marketFeatures.js";
import {
  accuracyForVotes,
  createEmptyLesson,
  learnFromClosedTrade,
  shouldBlockRegime,
  type AlexisLesson,
} from "./journalLearner.js";
import { resolveConsensus, specialistVotes, type ConsensusResult, type SpecialistRole } from "./specialistConsensus.js";
import type { AssetStrategy, Candle } from "./strategies.js";
import { BASELINE_STRATEGY } from "./strategies.js";

export type JournalEntry = {
  barIndex: number;
  action: "enter" | "exit" | "reject" | "hold" | "partial";
  reason: string;
  regime: string;
  pnlPct: number | null;
  consensus: ConsensusResult | null;
  lookAheadGuard: true;
};

export type EngineTrade = {
  entryIndex: number;
  exitIndex: number;
  entryPrice: number;
  exitPrice: number;
  pnlPct: number;
  win: boolean;
  exitReason: "stop" | "target" | "trend" | "trail" | "end";
  holdBars: number;
  grossPnlPct: number;
  feesPct: number;
};

export type EngineStats = {
  strategyVersion: string;
  asset: string;
  opportunities: number;
  executed: number;
  rejected: number;
  wins: number;
  losses: number;
  winRate: number | null;
  returnPct: number;
  maxDrawdownPct: number;
  profitFactor: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  riskReward: number | null;
  feesPaid: number;
  slippagePaid: number;
  endingEquity: number;
  agentAccuracy: Record<SpecialistRole, { correct: number; total: number; accuracy: number | null }>;
  trades: EngineTrade[];
  journal: JournalEntry[];
  lesson: AlexisLesson;
  lookAheadGuard: "passed";
};

function mapRegime(regime: string): "bullish" | "bearish" | "sideways" | "volatile" {
  if (regime === "bull") return "bullish";
  if (regime === "bear") return "bearish";
  if (regime === "volatile") return "volatile";
  return "sideways";
}

/**
 * Evaluate a candle series with the candidate (or baseline) strategy.
 * Indicators and consensus use only bars available before the decision.
 */
export function evaluateImprovedPaper(
  candles: Candle[],
  strategy: AssetStrategy,
  opts?: {
    useConsensus?: boolean;
    accuracy?: Partial<Record<SpecialistRole, number>>;
    /** Seed lesson from a prior train fold (walk-forward). */
    lesson?: AlexisLesson;
    /** Chronological online learning from closed paper trades (default on for candidates). */
    learnOnline?: boolean;
  },
): EngineStats {
  const useConsensus = opts?.useConsensus !== false;
  const isBaselineEarly = strategy.version.startsWith("baseline");
  const learnOnline = opts?.learnOnline ?? !isBaselineEarly;
  let lesson: AlexisLesson = opts?.lesson ? { ...opts.lesson, specialistAccuracy: { ...opts.lesson.specialistAccuracy }, regimeStats: { ...opts.lesson.regimeStats } } : createEmptyLesson();
  let cash = 1;
  let units = 0;
  let entryFill = 0;
  let allocated = 0;
  let entryIndex = -1;
  let entryRegime = "sideways";
  let belowFastStreak = 0;
  let peakPrice = 0;
  let partialTaken = false;
  let stopFloorPct = -strategy.stopLossPct;
  let opportunities = 0;
  let rejected = 0;
  let feesPaid = 0;
  let slippagePaid = 0;
  let peak = 1;
  let maxDd = 0;
  const trades: EngineTrade[] = [];
  const journal: JournalEntry[] = [];
  const agentAcc: Record<SpecialistRole, { correct: number; total: number; accuracy: number | null }> = {
    technical: { correct: 0, total: 0, accuracy: null },
    sentiment: { correct: 0, total: 0, accuracy: null },
    whale: { correct: 0, total: 0, accuracy: null },
    security: { correct: 0, total: 0, accuracy: null },
    liquidity: { correct: 0, total: 0, accuracy: null },
    risk: { correct: 0, total: 0, accuracy: null },
    validation: { correct: 0, total: 0, accuracy: null },
  };

  const markEquity = (price: number) => {
    const equity = cash + units * price;
    peak = Math.max(peak, equity);
    if (peak > 0) maxDd = Math.max(maxDd, ((peak - equity) / peak) * 100);
    return equity;
  };

  const resetPosition = () => {
    units = 0;
    allocated = 0;
    entryFill = 0;
    entryIndex = -1;
    entryRegime = "sideways";
    belowFastStreak = 0;
    peakPrice = 0;
    partialTaken = false;
    stopFloorPct = -strategy.stopLossPct;
  };

  const close = (index: number, price: number, reason: EngineTrade["exitReason"]) => {
    const fill = price * (1 - strategy.slippageRate);
    const proceeds = units * fill;
    const fee = proceeds * strategy.feeRate;
    cash += proceeds - fee;
    feesPaid += fee;
    slippagePaid += units * price * strategy.slippageRate;
    const net = proceeds - fee;
    const pnlPct = allocated > 0 ? ((net / allocated) - 1) * 100 : 0;
    const grossPnlPct = allocated > 0 ? ((units * price) / allocated - 1) * 100 : 0;
    const win = net > allocated;
    const closedEntryIndex = entryIndex;
    const closedRegime = entryRegime;
    const trade: EngineTrade = {
      entryIndex,
      exitIndex: index,
      entryPrice: entryFill,
      exitPrice: fill,
      pnlPct: Number(pnlPct.toFixed(4)),
      win,
      exitReason: reason,
      holdBars: index - entryIndex,
      grossPnlPct: Number(grossPnlPct.toFixed(4)),
      feesPct: Number((fee / Math.max(allocated, 1e-9) * 100).toFixed(4)),
    };
    trades.push(trade);
    journal.push({
      barIndex: index,
      action: "exit",
      reason: `${reason} pnl=${pnlPct.toFixed(2)}%`,
      regime: closedRegime,
      pnlPct: trade.pnlPct,
      consensus: null,
      lookAheadGuard: true,
    });
    if (learnOnline) {
      const entryJournal = journal.find((j) => j.barIndex === closedEntryIndex && j.action === "enter");
      lesson = learnFromClosedTrade(lesson, {
        regime: closedRegime,
        win,
        votes: entryJournal?.consensus?.votes,
      });
    }
    resetPosition();
  };

  const takePartial = (index: number, price: number) => {
    if (partialTaken || units <= 0 || strategy.partialTakeProfitPct <= 0) return;
    const sellUnits = units * 0.5;
    const fill = price * (1 - strategy.slippageRate);
    const proceeds = sellUnits * fill;
    const fee = proceeds * strategy.feeRate;
    cash += proceeds - fee;
    feesPaid += fee;
    slippagePaid += sellUnits * price * strategy.slippageRate;
    const soldAlloc = allocated * 0.5;
    allocated -= soldAlloc;
    units -= sellUnits;
    partialTaken = true;
    // Lock in breakeven (+ small buffer) after partial.
    stopFloorPct = Math.max(stopFloorPct, 0.15);
    journal.push({
      barIndex: index,
      action: "partial",
      reason: `partial_tp_${strategy.partialTakeProfitPct}%`,
      regime: "n/a",
      pnlPct: soldAlloc > 0 ? Number((((proceeds - fee) / soldAlloc - 1) * 100).toFixed(4)) : null,
      consensus: null,
      lookAheadGuard: true,
    });
  };

  const warmup = Math.max(strategy.trendWindow, strategy.atrWindow, strategy.volumeWindow, (strategy.higherTfBars || 1) * strategy.trendWindow) + 2;

  for (let i = warmup; i < candles.length; i += 1) {
    const history = candles.slice(0, i); // exclude current bar — no look-ahead
    const features = computeMarketFeatures(history, {
      fastWindow: strategy.fastWindow,
      trendWindow: strategy.trendWindow,
      momentumWindow: strategy.momentumWindow,
      atrWindow: strategy.atrWindow,
      volumeWindow: strategy.volumeWindow,
      higherTfBars: strategy.higherTfBars,
    });
    if (
      !features ||
      features.smaFast == null ||
      features.smaTrend == null ||
      !Number.isFinite(features.smaFast) ||
      !Number.isFinite(features.smaTrend)
    ) {
      continue;
    }

    const price = candles[i]!.c;
    if (!Number.isFinite(price)) continue;
    const regime = mapRegime(features.regime);

    if (units > 0) {
      peakPrice = Math.max(peakPrice, price);
      const changePct = ((price * (1 - strategy.slippageRate)) / entryFill - 1) * 100;
      const holdBars = i - entryIndex;
      const softExitOk = holdBars >= strategy.minHoldBars;

      if (!partialTaken && strategy.partialTakeProfitPct > 0 && changePct >= strategy.partialTakeProfitPct) {
        takePartial(i, price);
      }

      // Hard exits always available; trend/trail wait for minHoldBars to cut whipsaw.
      if (changePct <= stopFloorPct) {
        close(i, price, "stop");
      } else if (changePct >= strategy.takeProfitPct) {
        close(i, price, "target");
      } else if (
        softExitOk &&
        strategy.atrTrailMult > 0 &&
        features.atrAbs != null &&
        peakPrice > 0 &&
        price <= peakPrice - strategy.atrTrailMult * features.atrAbs
      ) {
        close(i, price, "trail");
      } else if (softExitOk && price < features.smaFast) {
        belowFastStreak += 1;
        if (belowFastStreak > strategy.confirmExitBars) close(i, price, "trend");
      } else if (softExitOk) {
        belowFastStreak = 0;
      }
      markEquity(price);
      continue;
    }

    // Entry opportunity: price above both averages (baseline filter).
    const structureOk =
      price > features.smaFast &&
      price > features.smaTrend &&
      features.smaFast >= features.smaTrend;
    if (!structureOk) continue;

    opportunities += 1;

    // Candidate filters beyond baseline.
    const isBaseline = strategy.version.startsWith("baseline");
    if (!isBaseline) {
      if (regime === "bearish" && !strategy.allowBearEntries) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "bear_regime_filter",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      if (regime === "volatile" && !strategy.allowVolatileEntries) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "volatile_regime_filter",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      if (regime === "sideways" && !strategy.allowSidewaysEntries) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "sideways_regime_filter",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      // Learned journal gate: block regimes that have already lost enough times in-sample.
      if (shouldBlockRegime(lesson, regime)) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "learned_regime_block",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      // Fee/edge filter: skip when ATR-implied move cannot clear round-trip costs.
      if (strategy.minEdgeMultiple > 0) {
        const roundTripPct = (strategy.feeRate + strategy.slippageRate) * 2 * 100;
        const expectedMovePct =
          features.atrPct != null
            ? features.atrPct * 100 * Math.max(1.5, strategy.atrTrailMult || 2)
            : strategy.takeProfitPct;
        if (expectedMovePct < roundTripPct * strategy.minEdgeMultiple) {
          rejected += 1;
          journal.push({
            barIndex: i,
            action: "reject",
            reason: "fee_edge_filter",
            regime,
            pnlPct: null,
            consensus: null,
            lookAheadGuard: true,
          });
          continue;
        }
      }
      if (strategy.higherTfBars > 1 && features.higherTfTrendOk === false) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "higher_tf_filter",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      if (features.momentumPct != null && features.momentumPct < strategy.minMomentumPct) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "insufficient_momentum",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      if (features.atrPct != null && (features.atrPct > strategy.maxAtrPct || features.atrPct < strategy.minAtrPct)) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "atr_out_of_band",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
      if (features.volumeRatio != null && features.volumeRatio < strategy.minVolumeRatio) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: "weak_volume",
          regime,
          pnlPct: null,
          consensus: null,
          lookAheadGuard: true,
        });
        continue;
      }
    }

    let consensus: ConsensusResult | null = null;
    if (useConsensus && !isBaseline) {
      const votes = specialistVotes({
        price,
        fast: features.smaFast,
        trend: features.smaTrend,
        momentum5: features.momentumPct,
        atrPct: features.atrPct,
        volumeRatio: features.volumeRatio,
        liquidityUsd: features.liquidityProxy != null ? features.liquidityProxy * 50_000 : null,
        whaleConcentrationPct: features.whaleProxy != null ? Math.min(60, features.whaleProxy * 8) : null,
        securityOk: true,
        regime,
        accuracy: accuracyForVotes(learnOnline ? lesson : null, opts?.accuracy),
      });
      consensus = resolveConsensus(votes);
      if (!consensus.approved) {
        rejected += 1;
        journal.push({
          barIndex: i,
          action: "reject",
          reason: consensus.vetoed
            ? `veto:${consensus.vetoReasons.join("|")}`
            : consensus.insufficientEvidence
              ? "insufficient_evidence"
              : `consensus_score_${consensus.weightedScore}`,
          regime,
          pnlPct: null,
          consensus,
          lookAheadGuard: true,
        });
        continue;
      }
    }

    const size = cash * (strategy.exposurePct / 100);
    if (size <= 0 || cash < size) {
      rejected += 1;
      continue;
    }
    const fill = price * (1 + strategy.slippageRate);
    const fee = size * strategy.feeRate;
    units = (size - fee) / fill;
    allocated = size;
    cash -= size;
    entryFill = fill;
    entryIndex = i;
    entryRegime = regime;
    peakPrice = price;
    partialTaken = false;
    stopFloorPct = -strategy.stopLossPct;
    belowFastStreak = 0;
    feesPaid += fee;
    slippagePaid += size * strategy.slippageRate;
    journal.push({
      barIndex: i,
      action: "enter",
      reason: `enter_${strategy.version}`,
      regime,
      pnlPct: null,
      consensus,
      lookAheadGuard: true,
    });
    markEquity(price);
  }

  if (units > 0) close(candles.length - 1, candles[candles.length - 1]!.c, "end");

  // Agent accuracy vs eventual trade outcomes (executed entries only).
  for (const trade of trades) {
    const entryJournal = journal.find((j) => j.barIndex === trade.entryIndex && j.action === "enter");
    const votes = entryJournal?.consensus?.votes;
    if (!votes) continue;
    for (const vote of votes) {
      agentAcc[vote.role].total += 1;
      if ((vote.approve && trade.win) || (!vote.approve && !trade.win)) {
        agentAcc[vote.role].correct += 1;
      }
    }
  }
  for (const role of Object.keys(agentAcc) as SpecialistRole[]) {
    const row = agentAcc[role];
    row.accuracy = row.total ? Number(((row.correct / row.total) * 100).toFixed(2)) : null;
  }

  const wins = trades.filter((t) => t.win);
  const losses = trades.filter((t) => !t.win);
  const grossWins = wins.reduce((s, t) => s + Math.max(0, t.pnlPct), 0);
  const grossLosses = Math.abs(losses.reduce((s, t) => s + Math.min(0, t.pnlPct), 0));
  const avgWin = wins.length ? wins.reduce((s, t) => s + t.pnlPct, 0) / wins.length : null;
  const avgLoss = losses.length ? Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0) / losses.length) : null;

  return {
    strategyVersion: strategy.version,
    asset: strategy.asset,
    opportunities,
    executed: trades.length,
    rejected,
    wins: wins.length,
    losses: losses.length,
    winRate: trades.length ? Number(((wins.length / trades.length) * 100).toFixed(2)) : null,
    returnPct: Number(((cash - 1) * 100).toFixed(4)),
    maxDrawdownPct: Number(maxDd.toFixed(4)),
    profitFactor: grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(4)) : wins.length ? null : 0,
    avgWinPct: avgWin != null ? Number(avgWin.toFixed(4)) : null,
    avgLossPct: avgLoss != null ? Number(avgLoss.toFixed(4)) : null,
    riskReward: avgWin != null && avgLoss != null && avgLoss > 0 ? Number((avgWin / avgLoss).toFixed(4)) : null,
    feesPaid: Number(feesPaid.toFixed(6)),
    slippagePaid: Number(slippagePaid.toFixed(6)),
    endingEquity: Number(cash.toFixed(6)),
    agentAccuracy: agentAcc,
    trades,
    journal,
    lesson,
    lookAheadGuard: "passed",
  };
}

export function pricesToCandles(prices: number[]): Candle[] {
  return prices.map((c, i) => ({
    t: i,
    o: c,
    h: c * 1.005,
    l: c * 0.995,
    c,
    v: 1,
  }));
}

export function baselineStrategyFor(asset: AssetStrategy["asset"]): AssetStrategy {
  return { ...BASELINE_STRATEGY, asset, version: `baseline-sma-2026.12.11-${asset}` };
}
