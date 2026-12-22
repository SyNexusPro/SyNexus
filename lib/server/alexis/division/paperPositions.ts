/**
 * Paper-mode position protection.
 * Exits on measured knowledge only: stop-loss, peak giveback, liquidity/security.
 * No hard take-profit ceiling — winners are not capped. A simulated exit is not a guaranteed sale.
 */
import { DEFAULT_CUSTOMER_RULES, HARD_MAX_EXPOSURE_PCT, OWNER_DEFAULT_EXPOSURE_PCT } from "../riskEngine.js";
import { inspectOpenPosition } from "./positions.js";
import { appendJournal } from "./journal.js";
import { publishAgentMessage } from "./agentBus.js";
import { releaseCapital } from "./reservations.js";
import { dynamicStopFloorNetPct, NET_PROFIT_TRAIL, netTrailReason } from "./netProfitTrail.js";

export type PaperPosition = {
  id: string;
  decisionId: string;
  mint: string;
  chain: string;
  amountSol: number;
  entryPriceUsd: number;
  /** Highest measured mark since entry — used for knowledge-based trail exits. */
  peakPriceUsd: number;
  openedAt: string;
  liquidityUsd: number | null;
  stopLossPct: number;
  /**
   * Legacy field: not used as a hard upside cap.
   * Kept for session compatibility; Spartan does not force-sell at this %.
   */
  takeProfitPct: number;
  /** Giveback from peak that triggers a knowledge exit while in profit (measured). */
  trailGivebackPct: number;
  /** Only the separate graduated-trail evaluation pins a round-trip cost at entry. */
  netTrailCostPct?: number;
  /** Optional custom net-profit trail arm threshold (% net) and open-profit retention fraction (0..1). */
  netTrailArmPct?: number;
  netTrailRetain?: number;
  /** Optional dynamic breakeven stop ratchet: once net peak >= breakevenArmPct, lift stop floor to breakevenFloorPct. */
  breakevenArmPct?: number;
  breakevenFloorPct?: number;
  /** Reviewed rule set that opened this position. Its trend exit uses the same rules. */
  strategyVersion?: string;
  /** Simulated entry fill and the settings its exit must use. */
  execution?: import("../execution/desk.js").PositionExecution;
  /** Legion analysts that said buy or sell when this position opened. */
  analystVotes?: { buy: string[]; sell: string[] };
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
  /** Additional measured exit reasons supplied by the risk guard (e.g. trend exit). Never delays other exits. */
  extraExitReasons?: string[];
};

const positions = new Map<string, PaperPosition>();

export function resetPaperPositionsForTests() {
  positions.clear();
}

export function listPaperPositions(): PaperPosition[] {
  return [...positions.values()];
}

/** One position per token. Repeat buys would multiply the size the risk rules approved. */
export function holdsPaperPosition(mint: string): boolean {
  return [...positions.values()].some((p) => p.status === "open" && p.mint === mint);
}

/** Restore saved paper positions after a restart. Existing entries are never overwritten. */
export function restorePaperPositions(saved: readonly PaperPosition[]): void {
  for (const position of saved) {
    if (position?.id && position.entryPriceUsd > 0 && !positions.has(position.id)) positions.set(position.id, { ...position });
  }
}

export function openPaperPosition(
  input: Omit<PaperPosition, "status" | "openedAt" | "takeProfitPct" | "peakPriceUsd" | "trailGivebackPct"> & {
    openedAt?: string;
    takeProfitPct?: number;
    peakPriceUsd?: number;
    trailGivebackPct?: number;
  },
): {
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
  if (!(input.entryPriceUsd > 0)) {
    return { ok: false, reason: "Measured entry price is required — no guessing." };
  }
  const position: PaperPosition = {
    ...input,
    peakPriceUsd: input.peakPriceUsd && input.peakPriceUsd > 0 ? input.peakPriceUsd : input.entryPriceUsd,
    stopLossPct: input.stopLossPct || DEFAULT_CUSTOMER_RULES.stopLossPct,
    takeProfitPct: input.takeProfitPct || DEFAULT_CUSTOMER_RULES.takeProfitPct,
    trailGivebackPct: input.trailGivebackPct ?? 10,
    openedAt: input.openedAt ?? new Date().toISOString(),
    status: "open",
  };
  positions.set(position.id, position);
  return { ok: true, reason: "Paper position opened.", position };
}

export function protectPaperPosition(id: string, mark: PaperMark, now = new Date()) {
  const position = positions.get(id);
  if (!position || position.status !== "open") {
    return {
      ok: false,
      reason: "Paper position is not open.",
      exitSimulated: false,
      guaranteedSale: false as const,
      changePct: null as number | null,
    };
  }
  const reasons: string[] = [];
  let changePct: number | null = null;
  if (mark.priceUsd != null && Number.isFinite(mark.priceUsd) && position.entryPriceUsd > 0) {
    changePct = ((mark.priceUsd / position.entryPriceUsd) - 1) * 100;
    // A mark the desk would discard as a data fault must not ratchet up the peak.
    if (Math.abs(changePct) <= 80 && mark.priceUsd > position.peakPriceUsd) {
      position.peakPriceUsd = mark.priceUsd;
    }
    if (changePct <= -position.stopLossPct + 1e-9) {
      reasons.push(`Stop-loss of ${position.stopLossPct}% was reached on the paper mark. This is not a guaranteed sale.`);
    }
    // Add protection; never suppress a tighter legacy exit, stop or emergency signal.
    if (position.netTrailCostPct != null && Math.abs(changePct) <= 80) {
      const peakPct = (position.peakPriceUsd / position.entryPriceUsd - 1) * 100;
      const peakNetPct = peakPct - position.netTrailCostPct;
      const currentNetPct = changePct - position.netTrailCostPct;
      const dynamicFloor = dynamicStopFloorNetPct({
        initialStopPct: position.stopLossPct,
        peakNetPct,
        breakevenArmPct: position.breakevenArmPct,
        breakevenFloorPct: position.breakevenFloorPct,
      });
      if (dynamicFloor > -position.stopLossPct + 1e-9 && currentNetPct <= dynamicFloor + 1e-9) {
        reasons.push(
          `Dynamic breakeven stop of +${dynamicFloor.toFixed(2)}% net (armed after +${position.breakevenArmPct}% net peak) was reached at ${currentNetPct.toFixed(2)}% net.`,
        );
      }
      const trailCfg = {
        armPct: position.netTrailArmPct ?? NET_PROFIT_TRAIL.armPct,
        retain: position.netTrailRetain ?? NET_PROFIT_TRAIL.retain,
      };
      const reason = netTrailReason(peakNetPct, currentNetPct, trailCfg);
      if (reason) reasons.push(reason);
    }
    // Knowledge exit: giveback from measured peak while still/in profit — not a hard upside cap.
    if (position.peakPriceUsd > position.entryPriceUsd && mark.priceUsd < position.peakPriceUsd) {
      const givebackPct = ((position.peakPriceUsd - mark.priceUsd) / position.peakPriceUsd) * 100;
      const fromEntryPct = changePct;
      if (fromEntryPct > 0 && givebackPct >= position.trailGivebackPct) {
        reasons.push(
          `Measured peak giveback of ${givebackPct.toFixed(2)}% (≥ ${position.trailGivebackPct}%) after a profitable mark. Not a hard profit ceiling.`,
        );
      }
    }
  }
  if (mark.openExposureSol > mark.walletSol * (HARD_MAX_EXPOSURE_PCT / 100)) {
    reasons.push("Open exposure exceeds the hard capital ceiling.");
  }
  // Do not force-exit solely because exposurePct > owner default — that was capping open winners.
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
  if (mark.extraExitReasons?.length) reasons.push(...mark.extraExitReasons.filter((r) => !reasons.includes(r)));
  if (!reasons.length) {
    return {
      ok: true,
      reason: "No protective exit condition is active.",
      exitSimulated: false,
      guaranteedSale: false as const,
      reasons,
      changePct,
    };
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
      changePct,
      peakPriceUsd: position.peakPriceUsd,
      exitSimulated: true,
      guaranteedSale: false,
      guaranteedMaxLoss: false,
      noUpsideCap: true,
    },
  });
  publishAgentMessage({
    from: "risk",
    to: "alexis",
    topic: "risk",
    mint: position.mint,
    body: `Paper knowledge exit simulated for ${position.id}. Not a guaranteed sale. No upside cap.`,
  });
  return {
    ok: true,
    reason: "Knowledge-based paper exit was simulated.",
    exitSimulated: true,
    guaranteedSale: false as const,
    guaranteedMaxLoss: false as const,
    reasons,
    changePct,
  };
}
