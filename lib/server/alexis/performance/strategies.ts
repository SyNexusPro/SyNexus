/**
 * Independent paper strategies for SOL, BTC, and ETH.
 * Baseline SMA rules remain in paperRisk.ts and are never overwritten here.
 */
import { PAPER_RISK_RULES } from "../paperRisk.js";

export type AssetId = "SOL" | "BTC" | "ETH";

export type AssetStrategy = {
  asset: AssetId;
  exposurePct: number;
  stopLossPct: number;
  takeProfitPct: number;
  feeRate: number;
  slippageRate: number;
  fastWindow: number;
  trendWindow: number;
  momentumWindow: number;
  minMomentumPct: number;
  atrWindow: number;
  maxAtrPct: number;
  minAtrPct: number;
  volumeWindow: number;
  minVolumeRatio: number;
  confirmExitBars: number;
  /** ATR trailing stop multiplier (0 = disabled). Exit when price <= peak - mult*ATR. */
  atrTrailMult: number;
  /** Scale out half the position at this unrealized % (0 = disabled). */
  partialTakeProfitPct: number;
  /** Require coarse higher-TF (N×bar) trend alignment for entries (0 = off). */
  higherTfBars: number;
  /** Bars before trend/trail exits may fire (stops/targets still immediate). */
  minHoldBars: number;
  /** Require expected move ≥ this × round-trip fee+slip (0 = off). */
  minEdgeMultiple: number;
  /** When false, sideways regime entries are rejected (bull-only path). */
  allowSidewaysEntries: boolean;
  allowBearEntries: false;
  allowVolatileEntries: boolean;
  version: string;
};

export const BASELINE_STRATEGY: AssetStrategy = {
  asset: "SOL",
  exposurePct: PAPER_RISK_RULES.exposurePct,
  stopLossPct: PAPER_RISK_RULES.stopLossPct,
  takeProfitPct: PAPER_RISK_RULES.takeProfitPct,
  feeRate: PAPER_RISK_RULES.feeRate,
  slippageRate: PAPER_RISK_RULES.slippageRate,
  fastWindow: PAPER_RISK_RULES.fastWindow,
  trendWindow: PAPER_RISK_RULES.trendWindow,
  momentumWindow: 5,
  minMomentumPct: 0,
  atrWindow: 14,
  maxAtrPct: 1,
  minAtrPct: 0,
  volumeWindow: 20,
  minVolumeRatio: 0,
  confirmExitBars: 0,
  atrTrailMult: 0,
  partialTakeProfitPct: 0,
  higherTfBars: 0,
  minHoldBars: 0,
  minEdgeMultiple: 0,
  allowSidewaysEntries: true,
  allowBearEntries: false,
  allowVolatileEntries: true,
  version: "baseline-sma-2026.12.11",
};

/**
 * Candidate strategies — promoted only after walk-forward validation.
 * SOL/ETH/BTC v4-learn: v4 exits + chronological journal teaching (specialist weights + regime blocks).
 */
export const CANDIDATE_STRATEGIES: Record<AssetId, AssetStrategy> = {
  SOL: {
    asset: "SOL",
    exposurePct: 8,
    stopLossPct: 4.8,
    takeProfitPct: 20,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 14,
    trendWindow: 48,
    momentumWindow: 8,
    minMomentumPct: 0.024,
    atrWindow: 14,
    maxAtrPct: 0.048,
    minAtrPct: 0.01,
    volumeWindow: 24,
    minVolumeRatio: 1.25,
    confirmExitBars: 3,
    atrTrailMult: 2.8,
    partialTakeProfitPct: 8,
    higherTfBars: 4,
    minHoldBars: 4,
    minEdgeMultiple: 2,
    allowSidewaysEntries: false,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-sol-v4-learn-2026.12.13",
  },
  BTC: {
    asset: "BTC",
    exposurePct: 8,
    stopLossPct: 4.5,
    takeProfitPct: 15,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 12,
    trendWindow: 52,
    momentumWindow: 10,
    minMomentumPct: 0.02,
    atrWindow: 14,
    maxAtrPct: 0.038,
    minAtrPct: 0.006,
    volumeWindow: 24,
    minVolumeRatio: 1.25,
    confirmExitBars: 3,
    atrTrailMult: 2.6,
    partialTakeProfitPct: 7,
    higherTfBars: 4,
    minHoldBars: 4,
    minEdgeMultiple: 2,
    allowSidewaysEntries: false,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-btc-v4-learn-2026.12.13",
  },
  ETH: {
    asset: "ETH",
    exposurePct: 6,
    stopLossPct: 5,
    takeProfitPct: 16,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 14,
    trendWindow: 48,
    momentumWindow: 9,
    minMomentumPct: 0.02,
    atrWindow: 14,
    maxAtrPct: 0.05,
    minAtrPct: 0.008,
    volumeWindow: 24,
    minVolumeRatio: 1.15,
    confirmExitBars: 3,
    atrTrailMult: 2.5,
    partialTakeProfitPct: 8,
    higherTfBars: 4,
    minHoldBars: 3,
    minEdgeMultiple: 2,
    allowSidewaysEntries: false,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-eth-v4-learn-2026.12.13",
  },
};

export type Candle = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number | null;
};
