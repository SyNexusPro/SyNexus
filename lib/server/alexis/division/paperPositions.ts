/**
 * Paper-mode position protection.
 * Stop-loss, exposure, liquidity, and scam checks prepare a simulated exit.
 * A simulated exit is not a guaranteed sale or a guaranteed maximum loss.
 */
import { DEFAULT_CUSTOMER_RULES, HARD_MAX_EXPOSURE_PCT, OWNER_DEFAULT_EXPOSURE_PCT } from "../riskEngine.js";
import { inspectOpenPosition } from "./positions.js";
import { appendJournal } from "./journal.js";
import { publishAgentMessage } from "./agentBus.js";
import { releaseCapital } from "./reservations.js";

export type PaperPosition = {
  id: string;
  decisionId: string;
  mint: string;
  chain: string;
  amountSol: number;
  entryPriceUsd: number;
  openedAt: string;
  liquidityUsd: number | null;
  stopLossPct: number;
  exposurePct: number;
  status: "open" | "exit_simulated";
};

export type PaperMark = {
  priceUsd: number | null;
  liquidityUsd: number | null;
  previousLiquidityUsd: number | null;
  permissionsChanged: boolean;
  suspiciousWhale: boolean;
  securityWarning: boolean;
  scamDetected: boolean;
  walletSol: number;
  openExposureSol: number;
};

const positions = new Map<string, PaperPosition>();

export function resetPaperPositionsForTests() {
  positions.clear();
}

export function listPaperPositions(): PaperPosition[] {
  return [...positions.values()];
}

export function openPaperPosition(input: Omit<PaperPosition, "status" | "openedAt"> & { openedAt?: string }): {
  ok: boolean;
  reason: string;
  position?: PaperPosition;
} {
  const exposureCap = Math.min(HARD_MAX_EXPOSURE_PCT, Math.max(input.exposurePct, 0));
  if (input.exposurePct > OWNER_DEFAULT_EXPOSURE_PCT && input.exposurePct > exposureCap) {
    return { ok: false, reason: "Exposure exceeds the approved limit." };
  }
  if (input.exposurePct > HARD_MAX_EXPOSURE_PCT) {
    return { ok: false, reason: "Exposure exceeds the hard capital ceiling." };
  }
  const position: PaperPosition = {
    ...input,
    stopLossPct: input.stopLossPct || DEFAULT_CUSTOMER_RULES.stopLossPct,
    openedAt: input.openedAt ?? new Date().toISOString(),
    status: "open",
  };
  positions.set(position.id, position);
  return { ok: true, reason: "Paper position opened.", position };
}

export function protectPaperPosition(id: string, mark: PaperMark, now = new Date()) {
  const position = positions.get(id);
  if (!position || position.status !== "open") {
    return { ok: false, reason: "Paper position is not open.", exitSimulated: false, guaranteedSale: false as const };
  }
  const reasons: string[] = [];
  if (mark.priceUsd != null && position.entryPriceUsd > 0) {
    const changePct = ((mark.priceUsd / position.entryPriceUsd) - 1) * 100;
    if (changePct <= -position.stopLossPct) {
      reasons.push(`Stop-loss of ${position.stopLossPct}% was reached on the paper mark. This is not a guaranteed sale.`);
    }
  }
  if (mark.openExposureSol > mark.walletSol * (HARD_MAX_EXPOSURE_PCT / 100)) {
    reasons.push("Open exposure exceeds the hard capital ceiling.");
  }
  if (position.exposurePct > OWNER_DEFAULT_EXPOSURE_PCT) {
    reasons.push("Position exposure exceeds the owner default until a stricter approved limit applies.");
  }
  const alert = inspectOpenPosition({
    id: position.id,
    mint: position.mint,
    chain: position.chain,
    liquidityUsd: mark.liquidityUsd,
    previousLiquidityUsd: mark.previousLiquidityUsd ?? position.liquidityUsd,
    exitPriceUsd: mark.priceUsd,
    previousExitPriceUsd: position.entryPriceUsd,
    permissionsChanged: mark.permissionsChanged,
    suspiciousWhale: mark.suspiciousWhale,
    securityWarning: mark.securityWarning,
    stopTriggered: reasons.some((reason) => reason.startsWith("Stop-loss")),
    openedAt: position.openedAt,
    holdingLimitMs: 7 * 24 * 60 * 60 * 1000,
    unresolvedTransaction: false,
    walletSol: mark.walletSol,
    accountingSol: mark.walletSol,
  }, now);
  reasons.push(...alert.reasons.filter((reason) => !reasons.includes(reason)));
  if (mark.scamDetected || mark.securityWarning) reasons.push("Scam or security warning requires an emergency exit proposal.");
  if (!reasons.length) {
    return { ok: true, reason: "No protective exit condition is active.", exitSimulated: false, guaranteedSale: false as const, reasons };
  }
  position.status = "exit_simulated";
  releaseCapital(position.decisionId);
  appendJournal({
    kind: "position_alert",
    decisionId: position.decisionId,
    simulated: true,
    payload: {
      positionId: position.id,
      reasons,
      exitSimulated: true,
      guaranteedSale: false,
      guaranteedMaxLoss: false,
    },
  });
  publishAgentMessage({
    from: "risk",
    to: "alexis",
    topic: "risk",
    mint: position.mint,
    body: `Paper emergency exit simulated for ${position.id}. Not a guaranteed sale.`,
  });
  return {
    ok: true,
    reason: "Emergency exit was simulated in paper mode.",
    exitSimulated: true,
    guaranteedSale: false as const,
    guaranteedMaxLoss: false as const,
    reasons,
  };
}
