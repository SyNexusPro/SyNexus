/**
 * Causal expectancy-based asset weighting and volatility-targeted position sizing (paper only).
 *
 * - Never looks ahead: weights derive exclusively from prior closed-trade outcomes.
 * - Drops/zeroes consistently negative-expectancy assets and holds their share in cash reserve.
 * - Caps any single asset at maxSingleAssetWeight (default 25%) and total exposure at Aegis HARD_MAX_EXPOSURE_PCT (50%).
 */
import { HARD_MAX_EXPOSURE_PCT } from "../riskEngine.js";

export type AssetClosedSummary = {
  asset: string;
  trades: number;
  netUsd: number;
  profitFactor: number | null;
};

export type AssetWeightOptions = {
  /** Maximum fraction of total portfolio book assignable to any single asset (default 0.25 = 25%). */
  maxSingleAssetWeight?: number;
  /** Maximum total active portfolio weight across all assets (default 0.50 = Aegis 50% hard cap). */
  maxTotalWeight?: number;
  /** Minimum closed trades required before dropping an asset as negative expectancy (default 3). */
  minSamplesToDrop?: number;
  /** Small neutral probe weight for assets with insufficient history (default 0.05 = 5%). */
  untestedProbeWeight?: number;
};

/**
 * Compute reserve-preserving asset weights from trailing closed trades only.
 * Returns weights in [0, maxSingleAssetWeight] whose sum is <= maxTotalWeight (<= 0.50 Aegis cap).
 * Unallocated weight stays safely in cash reserve rather than concentrating into a single coin.
 */
export function computeCausalAssetWeights(
  history: AssetClosedSummary[],
  opts: AssetWeightOptions = {},
): { weights: Record<string, number>; reserveFraction: number } {
  const maxSingle = Math.min(HARD_MAX_EXPOSURE_PCT / 100, Math.max(0.05, opts.maxSingleAssetWeight ?? 0.25));
  const maxTotal = Math.min(HARD_MAX_EXPOSURE_PCT / 100, Math.max(0.05, opts.maxTotalWeight ?? HARD_MAX_EXPOSURE_PCT / 100));
  const minSamples = Math.max(1, opts.minSamplesToDrop ?? 3);
  const probeWeight = Math.min(maxSingle, Math.max(0, opts.untestedProbeWeight ?? 0.05));

  const raw: Record<string, number> = {};
  for (const row of history) {
    if (row.trades < minSamples) {
      raw[row.asset] = probeWeight;
      continue;
    }
    const pf = row.profitFactor != null && Number.isFinite(row.profitFactor) ? row.profitFactor : row.netUsd > 0 ? 2 : 0;
    if (row.netUsd > 0 && pf >= 1.0) {
      // Scale weight by risk-adjusted profit factor and sample reliability, bounded by maxSingle.
      raw[row.asset] = Math.min(maxSingle, 0.08 * Math.min(pf, 3) * Math.min(1.5, Math.sqrt(row.trades / minSamples)));
    } else {
      // Consistently negative expectancy -> drop to 0 and keep capital in reserve.
      raw[row.asset] = 0;
    }
  }

  const total = Object.values(raw).reduce((s, v) => s + v, 0);
  const scale = total > maxTotal && total > 0 ? maxTotal / total : 1;
  const weights: Record<string, number> = {};
  let allocated = 0;
  for (const [asset, w] of Object.entries(raw)) {
    const capped = Number(Math.min(maxSingle, w * scale).toFixed(4));
    weights[asset] = capped;
    allocated += capped;
  }

  return {
    weights,
    reserveFraction: Number(Math.max(0, 1 - allocated).toFixed(4)),
  };
}

/**
 * Fixed-fractional + volatility-targeted position size (% of book), strictly <= Aegis HARD_MAX_EXPOSURE_PCT (50%).
 */
export function computeVolTargetedSizePct(params: {
  baseMaxExposurePct: number;
  stopLossPct: number;
  riskPerTradePct?: number;
  atrPct?: number | null;
  targetVolAtrPct?: number;
  minExposurePct?: number;
}): number {
  const cap = Math.min(HARD_MAX_EXPOSURE_PCT, Math.max(0, params.baseMaxExposurePct));
  let size = cap;
  if ((params.riskPerTradePct ?? 0) > 0 && params.stopLossPct > 0) {
    size = Math.min(cap, (params.riskPerTradePct! / params.stopLossPct) * 100);
  }
  if ((params.targetVolAtrPct ?? 0) > 0 && params.atrPct != null && params.atrPct > 0) {
    size = Math.min(cap, size * (params.targetVolAtrPct! / params.atrPct));
  }
  if ((params.minExposurePct ?? 0) > 0) {
    size = Math.max(Math.min(params.minExposurePct!, cap), size);
  }
  return Number(Math.min(HARD_MAX_EXPOSURE_PCT, Math.max(0, size)).toFixed(4));
}
