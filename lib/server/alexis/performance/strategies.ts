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
  // ---- Risk-optimization extensions (all optional; undefined/0 = legacy behavior) ----
  /** Evaluate stop/trail on bar high/low (stop checked first = pessimistic) instead of close only. */
  intrabarExits?: boolean;
  /** Volatility-adjusted stop: stop% = clamp(mult * ATR% * 100, volStopMinPct, volStopMaxPct) set at entry. */
  volStopAtrMult?: number;
  volStopMinPct?: number;
  volStopMaxPct?: number;
  /** Fee-aware profit trail: arms only after peak gain >= mult x round-trip cost (fees + slippage). */
  trailArmCostMultiple?: number;
  /** Once armed, exit when this % of the peak open profit has been given back. */
  trailGivebackOfProfitPct?: number;
  /** Legacy desk giveback: exit when price <= peak*(1-pct) while above entry (replicates paperPositions.ts). */
  legacyGivebackPct?: number;
  /** Bars to wait after any exit before a new entry (entries only; exits are never delayed). */
  cooldownBars?: number;
  /** Extra wait after a stop-out. */
  cooldownAfterStopBars?: number;
  /** "structure" = SMA structure (default). "always" = enter whenever flat (replicates the desk's unfiltered entries). */
  entryMode?: "structure" | "always";
  /** Expected move = ATR% x this (default keeps legacy formula). Used with minEdgeMultiple. */
  edgeAtrMult?: number;
  /** Replicates the observed desk bug: force exit on the bar after entry. */
  forceExitAfterBars?: number;
  /** Specialist weighting: "assumed" (legacy default priors) or "verified" (measured lift only). */
  specialistWeighting?: "assumed" | "verified";
  // ---- Dynamic stop, net-trail, and volatility-targeted sizing extensions (paper only) ----
  /** Once net unrealized gain >= breakevenArmPct, ratchet stop floor up to breakevenFloorPct (net %). */
  breakevenArmPct?: number;
  breakevenFloorPct?: number;
  /** Override net-profit trail arming threshold (% net after estimated round-trip costs). */
  netTrailArmPct?: number;
  /** Override net-profit trail retention fraction (0..1, e.g. 0.65 retains 65% of peak open net profit). */
  netTrailRetain?: number;
  /** Fixed-fractional risk budget per trade (% of equity risked to initial stop), strictly <= 50% Aegis cap. */
  riskPerTradePct?: number;
  /** Volatility-targeting ATR% reference (e.g. 0.015 = 1.5% hourly ATR); scales size inversely to ATR. */
  targetVolAtrPct?: number;
  /** Minimum exposure % floor when dynamic sizing is enabled. */
  minExposurePct?: number;
  /** When true, rely on stops + dynamic breakeven + profit trail instead of fast-SMA streak trend exit. */
  disableTrendExit?: boolean;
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
