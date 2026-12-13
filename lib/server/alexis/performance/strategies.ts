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
  allowBearEntries: false,
  allowVolatileEntries: true,
  version: "baseline-sma-2026.12.11",
};

/** Candidate strategies — promoted only after walk-forward validation. */
export const CANDIDATE_STRATEGIES: Record<AssetId, AssetStrategy> = {
  SOL: {
    asset: "SOL",
    exposurePct: 10,
    stopLossPct: 8,
    takeProfitPct: 16,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 12,
    trendWindow: 36,
    momentumWindow: 5,
    minMomentumPct: 0.015,
    atrWindow: 14,
    maxAtrPct: 0.07,
    minAtrPct: 0.008,
    volumeWindow: 20,
    minVolumeRatio: 0.95,
    confirmExitBars: 1,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-sol-v1-2026.12.11",
  },
  BTC: {
    asset: "BTC",
    exposurePct: 10,
    stopLossPct: 6,
    takeProfitPct: 12,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 10,
    trendWindow: 40,
    momentumWindow: 7,
    minMomentumPct: 0.012,
    atrWindow: 14,
    maxAtrPct: 0.05,
    minAtrPct: 0.005,
    volumeWindow: 20,
    minVolumeRatio: 1.0,
    confirmExitBars: 2,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-btc-v1-2026.12.11",
  },
  ETH: {
    asset: "ETH",
    exposurePct: 8,
    stopLossPct: 7,
    takeProfitPct: 14,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 12,
    trendWindow: 42,
    momentumWindow: 6,
    minMomentumPct: 0.014,
    atrWindow: 14,
    maxAtrPct: 0.06,
    minAtrPct: 0.006,
    volumeWindow: 20,
    minVolumeRatio: 1.0,
    confirmExitBars: 2,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-eth-v1-2026.12.11",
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
