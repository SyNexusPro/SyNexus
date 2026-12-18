import type { AssetStrategy, Candle } from "./strategies.js";

export const ENTRY_HISTORY_HOURS = 480;
const HORIZON = 12;
const MIN_OBSERVATIONS = 8;

export type EntryEvidence = {
  allow: boolean;
  reason: string;
  observations: number;
  meanNetPct: number | null;
  positive: number;
};

/**
 * Additional owner-paper veto, never an authorization. Estimate signed follow-through
 * from earlier momentum + volume setups in this asset, not from the size of its range.
 * These are price observations, not fills, specialist wins or realized desk outcomes.
 */
export function entryEvidence(
  closed: readonly Candle[],
  strategy: AssetStrategy,
  decisionSec: number,
): EntryEvidence {
  const bars = closed.slice(-ENTRY_HISTORY_HOURS);
  const last = bars.length - 1;
  const { momentumWindow, volumeWindow, minMomentumPct, minVolumeRatio, feeRate, slippageRate } = strategy;
  const reject = (reason: string): EntryEvidence =>
    ({ allow: false, reason, observations: 0, positive: 0, meanNetPct: null });
  if (bars.length < ENTRY_HISTORY_HOURS) return reject("history_short");
  if (![momentumWindow, volumeWindow].every(n => Number.isInteger(n) && n > 0 && n <= last) ||
    ![minMomentumPct, minVolumeRatio].every(Number.isFinite) ||
    ![feeRate, slippageRate].every(n => Number.isFinite(n) && n >= 0 && n < 1)) return reject("invalid_strategy");
  if (bars[last]!.t !== Math.floor(decisionSec / 3600) * 3600 - 3600) return reject("stale_or_forming_hour");
  for (const [i, b] of bars.entries()) {
    if (!Number.isInteger(b.t) || (i && b.t !== bars[i - 1]!.t + 3600)) return reject("hourly_gap");
    if (![b.o, b.h, b.l, b.c].every(x => Number.isFinite(x) && x > 0) ||
      b.l > Math.min(b.o, b.c) || b.h < Math.max(b.o, b.c) ||
      b.v == null || !Number.isFinite(b.v) || b.v < 0) return reject("invalid_bar");
  }
  // Compare a completed bar with the preceding volume window, never a stale prior print.
  function confirmed(i: number) {
    const bar = bars[i]!;
    if (!bar.v || bar.c / bars[i - momentumWindow]!.c - 1 < minMomentumPct) return false;
    let volume = 0;
    for (let j = i - volumeWindow; j < i; j++) volume += bars[j]!.v!;
    return volume > 0 && bar.v >= minVolumeRatio * volume / volumeWindow;
  }
  if (!confirmed(last)) return reject("momentum_or_volume_faded");

  // Buy and sell at subsequent opens, both already observed. Space samples so
  // a burst of consecutive signals cannot count the same twelve hours repeatedly.
  const netMultiplier = (1 - feeRate) ** 2 * (1 - slippageRate) / (1 + slippageRate);
  let observations = 0, positive = 0, sum = 0;
  for (let i = Math.max(momentumWindow, volumeWindow); i + 1 + HORIZON <= last; i++) {
    if (!confirmed(i)) continue;
    const start = bars[i + 1]!, end = bars[i + 1 + HORIZON]!;
    if (!start.v || !end.v) return reject("unpriced_observation");
    const netPct = (end.o / start.o * netMultiplier - 1) * 100;
    sum += netPct;
    observations++;
    if (netPct > 0) positive++;
    i += HORIZON - 1;
  }
  const meanNetPct = observations ? sum / observations : null;
  const reason = observations < MIN_OBSERVATIONS ? "insufficient_observations"
    : meanNetPct == null || !Number.isFinite(meanNetPct) || meanNetPct <= 1e-9 ? "no_net_edge"
    : positive / observations < 0.4 ? "weak_follow_through" : "measured_follow_through";
  return { allow: reason === "measured_follow_through", reason, observations, positive, meanNetPct };
}
