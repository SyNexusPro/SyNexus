export type NetProfitTrailConfig = {
  readonly armPct: number;
  readonly retain: number;
  readonly stopPct: number;
  readonly breakevenArmPct?: number;
  readonly breakevenFloorPct?: number;
};

/** Paper experiment only. All returns are percentage points on the position, not the wallet. */
export const NET_PROFIT_TRAIL: NetProfitTrailConfig = { armPct: 5, retain: 0.6, stopPct: 8 } as const;

/**
 * Tighter dynamic paper risk profile:
 * - Initial stop 5% (tighter than 8%/12% research stops)
 * - Breakeven ratchet: once net unrealized gain hits +2.5%, lift stop floor to +0.2% net
 * - Earlier net-profit trail: arm at +4% net, retain 65% of peak open net profit (no upside cap)
 */
export const DYNAMIC_NET_TRAIL: NetProfitTrailConfig = {
  armPct: 4,
  retain: 0.65,
  stopPct: 5,
  breakevenArmPct: 2.5,
  breakevenFloorPct: 0.2,
} as const;

export function netTrailFloor(peakNetPct: number, cfg: Pick<NetProfitTrailConfig, "armPct" | "retain"> = NET_PROFIT_TRAIL): number | null {
  // Comparisons at a decimal boundary (e.g. $105.70 / $100) can differ by a few ulps.
  if (!Number.isFinite(peakNetPct) || peakNetPct + 1e-9 < cfg.armPct) return null;
  return peakNetPct * cfg.retain;
}

export function netTrailReason(
  peakNetPct: number,
  currentNetPct: number,
  cfg: Pick<NetProfitTrailConfig, "armPct" | "retain"> = NET_PROFIT_TRAIL,
): string | null {
  const floor = netTrailFloor(peakNetPct, cfg);
  if (floor == null || !Number.isFinite(currentNetPct) || currentNetPct > floor + 1e-9) return null;
  return `Net profit trail: peak ${peakNetPct.toFixed(4)}%, floor ${floor.toFixed(4)}% ` +
    `(${Math.round(cfg.retain * 100)}% retained), observed ${currentNetPct.toFixed(4)}% after estimated costs.`;
}

/**
 * Dynamic stop floor (net %): stays at -initialStopPct early in the trade, then steps up to
 * breakevenFloorPct once peakNetPct reaches breakevenArmPct. Never moves backward.
 */
export function dynamicStopFloorNetPct(params: {
  initialStopPct: number;
  peakNetPct: number;
  breakevenArmPct?: number;
  breakevenFloorPct?: number;
}): number {
  const base = -Math.abs(params.initialStopPct);
  const arm = params.breakevenArmPct;
  if (arm == null || !(arm > 0) || !Number.isFinite(params.peakNetPct)) return base;
  if (params.peakNetPct + 1e-9 >= arm) {
    return Math.max(base, params.breakevenFloorPct ?? 0.2);
  }
  return base;
}
