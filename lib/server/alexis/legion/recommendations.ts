/**
 * D10-W09 — Recommended improvements from measured data only.
 * Never invents edge. Never opens trades.
 */
import type { LeaderboardRow } from "./ledger.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";

export type Improvement = {
  id: string;
  from: string;
  action: string;
  evidence: string;
};

export function recommendImprovements(input: {
  board: readonly LeaderboardRow[];
  rejectedForCost?: number;
  failedOrders?: number;
  winRateAfterFees?: number | null;
}): Improvement[] {
  const out: Improvement[] = [];
  const trustedSell = input.board.filter((r) => r.status === "trusted" && r.side === "sell");
  const trustedBuy = input.board.filter((r) => r.status === "trusted" && r.side === "buy");
  const quarantined = input.board.filter((r) => r.status === "quarantined");

  if (!trustedBuy.length) {
    out.push({
      id: "R-BUY-TRUST",
      from: "analyst leaderboard",
      action: "Keep entries stand-aside until at least one buy analyst earns trusted standing after fees.",
      evidence: `trustedBuy=${trustedBuy.length}`,
    });
  }
  if (trustedSell.length) {
    out.push({
      id: "R-SELL-TRUST",
      from: "analyst leaderboard",
      action: "Weight exits toward trusted sell analysts on held paper inventory only.",
      evidence: trustedSell.map((r) => r.id).join(","),
    });
  }
  if (quarantined.length) {
    out.push({
      id: "R-QUARANTINE",
      from: "analyst leaderboard",
      action: "Do not restore influence for quarantined analysts until clean retest hours complete.",
      evidence: quarantined.map((r) => `${r.id}:${r.why}`).join("; ").slice(0, 240),
    });
  }
  if ((input.rejectedForCost ?? 0) > 0) {
    out.push({
      id: "R-COST-GATE",
      from: "execution desk",
      action: "Keep the round-trip cost gate; rejected unprofitable entries are working as designed.",
      evidence: `rejectedForCost=${input.rejectedForCost}`,
    });
  }
  if ((input.failedOrders ?? 0) >= 3) {
    out.push({
      id: "R-FAIL-PAUSE",
      from: "execution desk",
      action: "Pause new entries after repeated failed fills until tape health recovers.",
      evidence: `failedOrders=${input.failedOrders}`,
    });
  }
  if (input.winRateAfterFees != null && input.winRateAfterFees < 0.4) {
    out.push({
      id: "R-WEAK-REGIME",
      from: "paper outcomes",
      action: "Block weak regimes under 40% after-fee win rate; prefer ≥72% measured regimes.",
      evidence: `winRateAfterFees=${input.winRateAfterFees}`,
    });
  }
  out.push({
    id: "R-LIVE-OFF",
    from: "olympus lockdown",
    action: "Live trading and copy trading remain hard-disabled.",
    evidence: `ALEXIS_LIVE_EXECUTION_HARD_OFF=${ALEXIS_LIVE_EXECUTION_HARD_OFF}`,
  });
  return out;
}

/** D10-W07 — Copy-signal summary under hard-off (honest empty). */
export function copySignalSummary(): {
  copyingEnabled: false;
  signals: [];
  note: string;
} {
  return {
    copyingEnabled: false,
    signals: [],
    note: "Copy-signal summary is empty while copy trading stays locked by owner order.",
  };
}

/** D09-W06 — After-fee realized PnL from gross move and measured costs (no double-count). */
export function afterFeeRealizedPnl(input: {
  grossPct: number;
  poolPct: number;
  platformPct: number;
  networkPct: number;
  slippagePct: number;
}): { grossPct: number; costPct: number; netPct: number } {
  const costPct = Math.max(0, input.poolPct) + Math.max(0, input.platformPct) + Math.max(0, input.networkPct) + Math.max(0, input.slippagePct);
  return { grossPct: input.grossPct, costPct, netPct: input.grossPct - costPct };
}
