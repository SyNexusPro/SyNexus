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
  // Championship remediation v2: fewer entries, stronger momentum/volume gates,
  // tighter risk — paper/OOS only. Live trading remains hard-off.
  SOL: {
    asset: "SOL",
    exposurePct: 8,
    stopLossPct: 6,
    takeProfitPct: 18,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 14,
    trendWindow: 48,
    momentumWindow: 8,
    minMomentumPct: 0.022,
    atrWindow: 14,
    maxAtrPct: 0.055,
    minAtrPct: 0.01,
    volumeWindow: 24,
    minVolumeRatio: 1.15,
    confirmExitBars: 2,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-sol-v2-2026.12.13",
  },
  BTC: {
    asset: "BTC",
    exposurePct: 8,
    stopLossPct: 5,
    takeProfitPct: 14,
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 12,
    trendWindow: 52,
    momentumWindow: 10,
    minMomentumPct: 0.018,
    atrWindow: 14,
    maxAtrPct: 0.04,
    minAtrPct: 0.006,
    volumeWindow: 24,
    minVolumeRatio: 1.2,
    confirmExitBars: 3,
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-btc-v2-2026.12.13",
  },
  ETH: {
    asset: "ETH",
    exposurePct: 6,
    stopLossPct: 5.5,
    takeProfitPct: 15,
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
    allowBearEntries: false,
    allowVolatileEntries: false,
    version: "candidate-eth-v2-2026.12.13",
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
