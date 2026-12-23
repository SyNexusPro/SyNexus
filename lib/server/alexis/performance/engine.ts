/**
 * Improved paper evaluation engine for Alexis performance upgrade.
 * Retains baseline comparison. Live trading stays off.
 */
import { computeMarketFeatures, type MarketFeatures } from "./marketFeatures.js";
import { entryEvidence, ENTRY_HISTORY_HOURS } from "./entryEvidence.js";
import { dynamicStopFloorNetPct, NET_PROFIT_TRAIL, netTrailReason } from "../division/netProfitTrail.js";
import { HARD_MAX_EXPOSURE_PCT } from "../riskEngine.js";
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
  exitReason: "stop" | "target" | "trend" | "trail" | "end" | "profit_trail" | "giveback" | "forced";
  holdBars: number;
  grossPnlPct: number;
  feesPct: number;
  /** Exact human-readable trigger for the exit. */
  exitDetail?: string;
  regime?: string;
  stopPct?: number;
  asset?: string;
  /** Fraction of the initial per-asset book, including both sides of the paper fill. */
  netBookChange?: number;
  bookFees?: number;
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
    /** Do not open new positions before this candle index (warm-up prefix for out-of-sample windows). */
    tradeFrom?: number;
    /** Precomputed causal features per bar (speed for large studies). Must use only bars before index i. */
    featuresAt?: (i: number) => MarketFeatures | null;
    /** Paired owner-paper experiment. Same closed-hour signals and next-open fills in both arms. */
    deskReplay?: "guard" | "measured";
  },
): EngineStats {
  const useConsensus = opts?.useConsensus !== false;
  const isBaselineEarly = strategy.version.startsWith("baseline");
  const learnOnline = opts?.learnOnline ?? !isBaselineEarly;
  let lesson: AlexisLesson = opts?.lesson ? { ...opts.lesson, specialistAccuracy: { ...opts.lesson.specialistAccuracy }, regimeStats: { ...opts.lesson.regimeStats } } : createEmptyLesson();
  // Verified specialist weighting: accuracy comes only from measured outcomes of this run's closed trades.
  // A role that approves every trade carries no information (lift 0) and stays neutral at 0.5.
  const verifiedWeighting = strategy.specialistWeighting === "verified";
  const VERIFIED_MIN_SAMPLES = 30;
  const verifiedStats: Record<string, { approvedN: number; approvedWins: number }> = {};
  let verifiedTotal = 0;
  let verifiedWins = 0;
  const verifiedAccuracy = (): Partial<Record<SpecialistRole, number>> => {
    const roles: SpecialistRole[] = ["technical", "sentiment", "whale", "security", "liquidity", "risk", "validation"];
    const out: Partial<Record<SpecialistRole, number>> = {};
    const overall = verifiedTotal > 0 ? verifiedWins / verifiedTotal : 0.5;
    for (const role of roles) {
      const row = verifiedStats[role];
      if (!row || row.approvedN < VERIFIED_MIN_SAMPLES || verifiedTotal < VERIFIED_MIN_SAMPLES) {
        out[role] = 0.5;
        continue;
      }
      const lift = row.approvedWins / row.approvedN - overall;
      out[role] = Number((0.5 + Math.max(-0.4, Math.min(0.4, lift))).toFixed(4));
    }
    return out;
  };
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
  let entryStopPct = strategy.stopLossPct;
  let pendingExit: { reason: EngineTrade["exitReason"]; detail: string } | undefined;
  let lastExitIndex = -1_000_000;
  let lastExitWasStop = false;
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

  const close = (index: number, price: number, reason: EngineTrade["exitReason"], detail?: string) => {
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
      exitDetail: detail ?? `${reason} at bar ${index}`,
      regime: closedRegime,
      stopPct: entryStopPct,
      asset: strategy.asset,
      ...(opts?.deskReplay ? { netBookChange: net - allocated, bookFees: allocated * strategy.feeRate + fee } : {}),
    };
    lastExitIndex = index;
    lastExitWasStop = reason === "stop";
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
    if (verifiedWeighting) {
      const entryVotes = journal.find((j) => j.barIndex === closedEntryIndex && j.action === "enter")?.consensus?.votes;
      if (entryVotes?.length) {
        verifiedTotal += 1;
        if (win) verifiedWins += 1;
        for (const vote of entryVotes) {
          if (!vote.approve) continue;
          const row = (verifiedStats[vote.role] ??= { approvedN: 0, approvedWins: 0 });
          row.approvedN += 1;
          if (win) row.approvedWins += 1;
        }
      }
    }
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
    // Keep a close-triggered sale pending through hours with no trades. Execute
    // on the first available print, without inspecting that hour's closing signal.
    if (pendingExit) {
      const bar = candles[i]!;
      if (!(Number(bar.v) > 0)) continue;
      close(i, bar.o, pendingExit.reason, pendingExit.detail);
      pendingExit = undefined;
      markEquity(bar.o);
      continue;
    }
    const features = opts?.featuresAt
      ? opts.featuresAt(i)
      : computeMarketFeatures(candles.slice(0, i), { // exclude current bar — no look-ahead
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
      const bar = candles[i]!;
      if (opts?.deskReplay) {
        if (!(Number(bar.v) > 0)) continue;
        // The standing stop is active even on the fill bar. Other decisions only
        // observe closes; never assume a candle's high happened before its low.
        const entry = candles[entryIndex]!.o;
        const costs = 200 * (strategy.feeRate + strategy.slippageRate);
        const net = (px: number) => (px / entry - 1) * 100 - costs;
        const priorPeakNet = net(peakPrice);
        const activeStopNetPct = dynamicStopFloorNetPct({
          initialStopPct: entryStopPct,
          peakNetPct: priorPeakNet,
          breakevenArmPct: strategy.breakevenArmPct,
          breakevenFloorPct: strategy.breakevenFloorPct,
        });
        // Convert stop floor into price (if still initial loss stop, match legacy entry*(1-stop/100); if breakeven/positive, include costs).
        const stop =
          activeStopNetPct > -entryStopPct + 1e-9
            ? entry * (1 + (activeStopNetPct + costs) / 100)
            : entry * (1 - entryStopPct / 100);
        if (bar.l <= stop) {
          close(i, Math.min(bar.o, stop), "stop", `low ${bar.l} reached dynamic stop ${activeStopNetPct.toFixed(2)}% (${stop.toFixed(6)})`);
        } else {
          peakPrice = Math.max(peakPrice, price);
          belowFastStreak = price < features.smaFast ? belowFastStreak + 1 : 0;
          const trailCfg = {
            armPct: strategy.netTrailArmPct ?? NET_PROFIT_TRAIL.armPct,
            retain: strategy.netTrailRetain ?? NET_PROFIT_TRAIL.retain,
          };
          const trail = netTrailReason(net(peakPrice), net(price), trailCfg);
          const giveback = strategy.legacyGivebackPct ?? 0;
          markEquity(price);
          if (trail) pendingExit = { reason: "profit_trail", detail: trail };
          else if (giveback > 0 && price > entry && price <= peakPrice * (1 - giveback / 100)) {
            pendingExit = { reason: "giveback", detail: `close ${price} fell ${giveback}% or more from ${peakPrice}` };
          } else if (!strategy.disableTrendExit && belowFastStreak > strategy.confirmExitBars) {
            pendingExit = { reason: "trend", detail: `${belowFastStreak} closes below fast SMA` };
          }
        }
        if (!units) markEquity(price);
        continue;
      }
      const intrabar = strategy.intrabarExits === true;
      const slip = strategy.slippageRate;
      const holdBars = i - entryIndex;
      const softExitOk = holdBars >= strategy.minHoldBars;
      const costPct = (strategy.feeRate + strategy.slippageRate) * 2 * 100;
      const gainAt = (px: number) => ((px * (1 - slip)) / entryFill - 1) * 100;
      const priceForGain = (gainPct: number) => (entryFill * (1 + gainPct / 100)) / (1 - slip);

      // Replicates the observed desk defect: positions closed on the bar after entry.
      if ((strategy.forceExitAfterBars ?? 0) > 0 && holdBars >= (strategy.forceExitAfterBars ?? 0)) {
        close(i, price, "forced", `forced exit ${holdBars} bar(s) after entry (desk defect replica)`);
        markEquity(price);
        continue;
      }

      // 1) Hard stop is always evaluated first (pessimistic ordering). Never delayed by cooldown or minHold.
      const stopPrice = priceForGain(stopFloorPct);
      const stopProbe = intrabar ? bar.l : price;
      if (gainAt(stopProbe) <= stopFloorPct) {
        const fillRef = intrabar ? Math.min(bar.o, stopPrice) : price;
        close(
          i,
          fillRef,
          "stop",
          `stop ${stopFloorPct.toFixed(2)}% (${entryStopPct.toFixed(2)}% at entry) touched: ${intrabar ? "low" : "close"} ${stopProbe.toFixed(6)} <= ${stopPrice.toFixed(6)}`,
        );
        markEquity(price);
        continue;
      }

      // Levels from the peak known BEFORE this bar: a true gap through them fills at the open.
      const trailArm = strategy.trailArmCostMultiple ?? 0;
      const trailGb = strategy.trailGivebackOfProfitPct ?? 50;
      const legacyG = strategy.legacyGivebackPct ?? 0;
      const prevPeakGain = gainAt(peakPrice);
      const prevTrailLevel = trailArm > 0 && prevPeakGain >= trailArm * costPct ? prevPeakGain * (1 - trailGb / 100) : null;
      const prevLegacyLevel = legacyG > 0 ? peakPrice * (1 - legacyG / 100) : null;
      const gapTrail = intrabar && prevTrailLevel != null && gainAt(bar.o) <= prevTrailLevel;
      const gapLegacy = intrabar && prevLegacyLevel != null && prevLegacyLevel > entryFill && bar.o <= prevLegacyLevel;

      peakPrice = Math.max(peakPrice, intrabar ? bar.h : price);
      const changePct = gainAt(price);

      // Dynamic stop ratchet: tighten stop up to breakeven (+costs) once net gain reaches breakevenArmPct.
      if ((strategy.breakevenArmPct ?? 0) > 0) {
        const netPeakPct = gainAt(peakPrice) - strategy.feeRate * 2 * 100;
        if (netPeakPct >= strategy.breakevenArmPct!) {
          const beGainFloor = (strategy.breakevenFloorPct ?? 0.2) + strategy.feeRate * 2 * 100;
          stopFloorPct = Math.max(stopFloorPct, beGainFloor);
        }
      }

      if (!partialTaken && strategy.partialTakeProfitPct > 0 && changePct >= strategy.partialTakeProfitPct) {
        takePartial(i, price);
      }

      const targetHit = intrabar ? gainAt(bar.h) >= strategy.takeProfitPct : changePct >= strategy.takeProfitPct;
      const peakGainPct = gainAt(peakPrice);
      const trailArmed = trailArm > 0 && peakGainPct >= trailArm * costPct;
      const trailLevelGain = trailArmed ? peakGainPct * (1 - trailGb / 100) : null;
      const trailProbe = intrabar ? bar.l : price;
      const legacyLevel = legacyG > 0 ? peakPrice * (1 - legacyG / 100) : null;

      if (targetHit) {
        close(i, intrabar ? priceForGain(strategy.takeProfitPct) : price, "target", `target ${strategy.takeProfitPct}% reached`);
      } else if (trailLevelGain != null && (gapTrail || gainAt(trailProbe) <= trailLevelGain)) {
        close(
          i,
          intrabar ? (gapTrail ? bar.o : priceForGain(trailLevelGain)) : price,
          "profit_trail",
          `profit trail: peak gain ${peakGainPct.toFixed(2)}% (armed >= ${(trailArm * costPct).toFixed(2)}% = ${trailArm}x round-trip cost ${costPct.toFixed(2)}%), gave back ${trailGb}% -> exit level +${trailLevelGain.toFixed(2)}%${gapTrail ? " (gapped through at open)" : ""}`,
        );
      } else if (legacyLevel != null && legacyLevel > entryFill && (gapLegacy || (intrabar ? bar.l : price) <= legacyLevel)) {
        close(
          i,
          intrabar ? (gapLegacy ? bar.o : legacyLevel) : price,
          "giveback",
          `legacy price giveback ${legacyG}% from peak ${peakPrice.toFixed(6)} (only fires once peak >= +${((1 / (1 - legacyG / 100) - 1) * 100).toFixed(2)}% over entry)`,
        );
      } else if (
        softExitOk &&
        strategy.atrTrailMult > 0 &&
        features.atrAbs != null &&
        peakPrice > 0 &&
        price <= peakPrice - strategy.atrTrailMult * features.atrAbs
      ) {
        close(i, price, "trail", `ATR trail ${strategy.atrTrailMult}x: close ${price.toFixed(6)} <= peak ${peakPrice.toFixed(6)} - ${strategy.atrTrailMult}*ATR`);
      } else if (!strategy.disableTrendExit && softExitOk && price < features.smaFast) {
        belowFastStreak += 1;
        if (belowFastStreak > strategy.confirmExitBars) close(i, price, "trend", `trend: close below fast SMA for ${belowFastStreak} bars`);
      } else if (softExitOk) {
        belowFastStreak = 0;
      }
      markEquity(price);
      continue;
    }

    if (i < (opts?.tradeFrom ?? 0)) continue;

    // Entry opportunity: price above both averages (baseline filter).
    const structureOk =
      price > features.smaFast &&
      price > features.smaTrend &&
      features.smaFast >= features.smaTrend;
    if (strategy.entryMode !== "always" && !structureOk) continue;

    opportunities += 1;

    // Anti-churn: only entries wait. Stops and every other exit stay live.
    const cool = (strategy.cooldownBars ?? 0) + (lastExitWasStop ? (strategy.cooldownAfterStopBars ?? 0) : 0);
    if (cool > 0 && i - lastExitIndex <= cool) {
      rejected += 1;
      journal.push({
        barIndex: i,
        action: "reject",
        reason: `cooldown_${cool}_bars_after_${lastExitWasStop ? "stop" : "exit"}`,
        regime,
        pnlPct: null,
        consensus: null,
        lookAheadGuard: true,
      });
      continue;
    }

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
            ? features.atrPct * 100 * (strategy.edgeAtrMult ?? Math.max(1.5, strategy.atrTrailMult || 2))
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
        accuracy: verifiedWeighting
          ? { ...verifiedAccuracy(), ...opts?.accuracy }
          : accuracyForVotes(learnOnline ? lesson : null, opts?.accuracy),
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

    if (opts?.deskReplay && (!candles[i + 1] || !(Number(candles[i]!.v) > 0))) continue;
    if (opts?.deskReplay === "measured") {
      const evidence = entryEvidence(candles.slice(Math.max(0, i + 1 - ENTRY_HISTORY_HOURS), i + 1),
        strategy, candles[i]!.t + 3600);
      if (!evidence.allow) {
        rejected++;
        journal.push({ barIndex: i, action: "reject", reason: `evidence:${evidence.reason}`,
          regime, pnlPct: null, consensus, lookAheadGuard: true });
        continue;
      }
    }
    // Compute entry stop distance BEFORE sizing so fixed-fractional / volatility-targeted sizing uses exact stop risk.
    let computedStopPct = strategy.stopLossPct;
    if ((strategy.volStopAtrMult ?? 0) > 0 && features.atrPct != null) {
      const lo = strategy.volStopMinPct ?? 1;
      const hi = strategy.volStopMaxPct ?? strategy.stopLossPct;
      computedStopPct = Math.max(lo, Math.min(hi, strategy.volStopAtrMult! * features.atrPct * 100));
    }

    // Position sizing: fixed-fractional risk per trade and/or volatility targeting, ALWAYS <= HARD_MAX_EXPOSURE_PCT (50%).
    const maxAllowedExposurePct = Math.min(HARD_MAX_EXPOSURE_PCT, Math.max(0, strategy.exposurePct));
    let effectiveExposurePct = maxAllowedExposurePct;
    if ((strategy.riskPerTradePct ?? 0) > 0 && computedStopPct > 0) {
      effectiveExposurePct = Math.min(maxAllowedExposurePct, (strategy.riskPerTradePct! / computedStopPct) * 100);
    }
    if ((strategy.targetVolAtrPct ?? 0) > 0 && features.atrPct != null && features.atrPct > 0) {
      const volScale = strategy.targetVolAtrPct! / features.atrPct;
      effectiveExposurePct = Math.min(maxAllowedExposurePct, effectiveExposurePct * volScale);
    }
    if ((strategy.minExposurePct ?? 0) > 0) {
      effectiveExposurePct = Math.max(Math.min(strategy.minExposurePct!, maxAllowedExposurePct), effectiveExposurePct);
    }
    effectiveExposurePct = Math.min(HARD_MAX_EXPOSURE_PCT, Math.max(0, effectiveExposurePct));

    const size = cash * (effectiveExposurePct / 100);
    if (size <= 0 || cash < size) {
      rejected += 1;
      continue;
    }
    const fillIndex = opts?.deskReplay ? i + 1 : i;
    // A venue hour with no prints cannot supply a simulated execution.
    if (opts?.deskReplay && !(Number(candles[fillIndex]!.v) > 0)) {
      rejected++;
      journal.push({ barIndex: fillIndex, action: "reject", reason: "no_execution_print",
        regime, pnlPct: null, consensus, lookAheadGuard: true });
      continue;
    }
    const reference = opts?.deskReplay ? candles[fillIndex]!.o : price;
    const fill = reference * (1 + strategy.slippageRate);
    const fee = size * strategy.feeRate;
    units = (size - fee) / fill;
    allocated = size;
    cash -= size;
    entryFill = fill;
    entryIndex = fillIndex;
    entryRegime = regime;
    peakPrice = reference;
    partialTaken = false;
    entryStopPct = computedStopPct;
    stopFloorPct = -entryStopPct;
    belowFastStreak = 0;
    feesPaid += fee;
    slippagePaid += size * strategy.slippageRate;
    journal.push({
      barIndex: fillIndex,
      action: "enter",
      reason: `enter_${strategy.version}`,
      regime,
      pnlPct: null,
      consensus,
      lookAheadGuard: true,
    });
    markEquity(reference);
  }

  if (units > 0) {
    const finalPrice = candles[candles.length - 1]!.c;
    close(candles.length - 1, finalPrice, "end", opts?.deskReplay
      ? "End of sample: mark remaining inventory at the final close less costs" : undefined);
    if (opts?.deskReplay) markEquity(finalPrice);
  }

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
