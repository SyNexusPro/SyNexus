/**
 * Continuous position protection. Produces alerts and exit proposals.
 * A stop condition is not a guaranteed sale or a guaranteed maximum loss.
 */
import { appendJournal } from "./journal.js";

export type OpenPosition = {
  id: string;
  mint: string;
  chain: string;
  liquidityUsd: number | null;
  previousLiquidityUsd: number | null;
  exitPriceUsd: number | null;
  previousExitPriceUsd: number | null;
  permissionsChanged: boolean;
  suspiciousWhale: boolean;
  securityWarning: boolean;
  stopTriggered: boolean;
  openedAt: string;
  holdingLimitMs: number;
  unresolvedTransaction: boolean;
  walletSol: number | null;
  accountingSol: number | null;
};

export type PositionAlert = {
  positionId: string;
  reasons: string[];
  exitProposal: boolean;
  guaranteedSale: false;
  guaranteedMaxLoss: false;
};

export function inspectOpenPosition(position: OpenPosition, now = new Date()): PositionAlert {
  const reasons: string[] = [];
  if (
    position.previousLiquidityUsd != null &&
    position.liquidityUsd != null &&
    position.liquidityUsd < position.previousLiquidityUsd * 0.7
  ) {
    reasons.push("Liquidity fell by more than 30%.");
  }
  if (
    position.previousExitPriceUsd != null &&
    position.exitPriceUsd != null &&
    position.exitPriceUsd < position.previousExitPriceUsd * 0.85
  ) {
    reasons.push("Executable exit price fell by more than 15%.");
  }
  if (position.permissionsChanged) reasons.push("Token permissions changed.");
  if (position.suspiciousWhale) reasons.push("Suspicious whale activity was observed.");
  if (position.securityWarning) reasons.push("A security warning is active.");
  if (position.stopTriggered) reasons.push("A stop condition was reached. This is not a guaranteed sale or a guaranteed maximum loss.");
  if (now.getTime() - Date.parse(position.openedAt) > position.holdingLimitMs) {
    reasons.push("Holding-time limit was reached.");
  }
  if (position.unresolvedTransaction) reasons.push("A transaction remains unresolved.");
  if (
    position.walletSol != null &&
    position.accountingSol != null &&
    Math.abs(position.walletSol - position.accountingSol) > 1e-6
  ) {
    reasons.push("Wallet balance conflicts with accounting.");
  }
  const alert: PositionAlert = {
    positionId: position.id,
    reasons,
    exitProposal: reasons.length > 0,
    guaranteedSale: false,
    guaranteedMaxLoss: false,
  };
  if (reasons.length) {
    appendJournal({
      kind: "position_alert",
      decisionId: position.id,
      simulated: true,
      payload: { reasons, guaranteedSale: false, guaranteedMaxLoss: false },
    });
  }
  return alert;
}
