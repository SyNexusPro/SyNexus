/**
 * Paper/simulation fill engine — never signs, broadcasts, or touches real wallets.
 */
import { randomUUID } from "node:crypto";
import { liveExecutionPermitted, liveLockdownSnapshot } from "./liveLockdown.js";
import { evaluateTradeRisk, type CustomerTradingRules } from "./riskEngine.js";
import { proposeTrade } from "./myrmidon/orchestrator.js";
import { appendAlexisAudit } from "./persistence.js";
import { assessSwap } from "../market/buyGate.js";
import { enforceSecurityVeto } from "./securityVeto.js";
import { evaluateCopyWallet, measurePaperConditions } from "./paperMarket.js";
import { applyPromotedPaperRules } from "./promotedPaperPolicy.js";

export type PaperFill = {
  id: string;
  at: string;
  mint: string;
  side: "buy" | "sell";
  amountSol: number;
  simulatedPriceUsd: number | null;
  status: "paper_fill" | "skipped" | "blocked_live_attempt";
  note: string;
};

export async function executePaperTrade(input: {
  env: Record<string, string | undefined>;
  userId: string;
  mint: string;
  amountSol: number;
  rules: CustomerTradingRules;
  simulatedWalletSol: number;
  openNotionalSol?: number;
  openPositions?: number;
  realizedPnlDaySol?: number;
  platformId?: string;
  copyWallet?: string;
}): Promise<PaperFill> {
  if (liveExecutionPermitted(input.env)) {
    // Should be unreachable under Olympus hard-off.
    return {
      id: randomUUID(),
      at: new Date().toISOString(),
      mint: input.mint,
      side: "buy",
      amountSol: input.amountSol,
      simulatedPriceUsd: null,
      status: "blocked_live_attempt",
      note: "Live execution path refused. Olympus lockdown active.",
    };
  }

  const lockdown = liveLockdownSnapshot(input.env);

  // Early deterministic veto (Hera honeypot / critical findings) before orchestration.
  const earlyVeto = enforceSecurityVeto({
    userId: input.userId,
    mint: input.mint,
    env: input.env,
    rules: input.rules,
    walletSol: input.simulatedWalletSol,
    proposedAmountSol: input.amountSol,
    openNotionalSol: input.openNotionalSol ?? 0,
    openPositions: input.openPositions ?? 0,
    realizedPnlDaySol: input.realizedPnlDaySol ?? 0,
    platformId: input.platformId || "simulate",
    requireScreen: false,
    liveExecutionRequested: false,
  });
  if (!earlyVeto.allowed) {
    const fill: PaperFill = {
      id: randomUUID(),
      at: new Date().toISOString(),
      mint: input.mint,
      side: "buy",
      amountSol: input.amountSol,
      simulatedPriceUsd: null,
      status: "skipped",
      note: `Security veto: ${earlyVeto.detail}`,
    };
    await appendAlexisAudit(input.env, { userId: input.userId, kind: "skipped", payload: { ...fill, veto: earlyVeto } as unknown as Record<string, unknown> });
    return fill;
  }

  const proposal = proposeTrade({
    userId: input.userId,
    mint: input.mint,
    side: "buy",
    amountSol: input.amountSol,
    proposedByDivision: "Vanguard",
  });
  if (proposal.status !== "queued" && proposal.status !== "accepted") {
    const fill: PaperFill = {
      id: proposal.id,
      at: new Date().toISOString(),
      mint: input.mint,
      side: "buy",
      amountSol: input.amountSol,
      simulatedPriceUsd: null,
      status: "skipped",
      note: proposal.reason,
    };
    await appendAlexisAudit(input.env, { userId: input.userId, kind: "skipped", payload: fill as unknown as Record<string, unknown> });
    return fill;
  }

  const market = await measurePaperConditions({
    mint: input.mint,
    amountSol: input.amountSol,
    env: input.env,
  });
  if (!market.ok) {
    const fill: PaperFill = {
      id: randomUUID(),
      at: new Date().toISOString(),
      mint: input.mint,
      side: "buy",
      amountSol: input.amountSol,
      simulatedPriceUsd: market.priceUsd,
      status: "skipped",
      note: `${market.reason} ${market.note}`,
    };
    await appendAlexisAudit(input.env, { userId: input.userId, kind: "skipped", payload: fill as unknown as Record<string, unknown> });
    return fill;
  }

  // Walk-forward-promoted SOL candidate tightens paper desk risk (never raises it).
  const promoted = applyPromotedPaperRules(
    input.rules,
    input.mint,
    input.simulatedWalletSol,
    input.amountSol,
  );
  const deskRules = promoted.rules;
  const deskAmountSol = promoted.amountSol;
  const promoteNote = promoted.overlay?.note ?? "";

  let copyNote = "";
  if (input.copyWallet) {
    const copy = await evaluateCopyWallet({
      wallet: input.copyWallet,
      enabled: deskRules.copyTradingEnabled,
      env: input.env,
    });
    copyNote = copy.reason;
    if (!copy.ok) {
      const fill: PaperFill = {
        id: randomUUID(),
        at: new Date().toISOString(),
        mint: input.mint,
        side: "buy",
        amountSol: deskAmountSol,
        simulatedPriceUsd: market.priceUsd,
        status: "skipped",
        note: copy.reason,
      };
      await appendAlexisAudit(input.env, { userId: input.userId, kind: "skipped", payload: fill as unknown as Record<string, unknown> });
      return fill;
    }
  }

  const risk = evaluateTradeRisk({
    rules: deskRules,
    walletSol: input.simulatedWalletSol,
    openNotionalSol: input.openNotionalSol ?? 0,
    openPositions: input.openPositions ?? 0,
    realizedPnlDaySol: input.realizedPnlDaySol ?? 0,
    realizedPnlWeekSol: input.realizedPnlDaySol ?? 0,
    proposedSide: "buy",
    proposedMint: input.mint,
    proposedAmountSol: deskAmountSol,
    estimatedSlippageBps: market.slippageBps,
    estimatedNetworkFeeSol: market.networkFeeSol,
    estimatedTradingFeeSol: market.tradingFeeSol,
    estimatedLiquidityUsd: market.liquidityUsd,
    platformId: input.platformId || "simulate",
    isCopyTrade: Boolean(input.copyWallet),
  });
  if (!risk.allowed) {
    const fill: PaperFill = {
      id: randomUUID(),
      at: new Date().toISOString(),
      mint: input.mint,
      side: "buy",
      amountSol: deskAmountSol,
      simulatedPriceUsd: null,
      status: "skipped",
      note: risk.skippedTradeExplanation || risk.reasons.join(" "),
    };
    await appendAlexisAudit(input.env, { userId: input.userId, kind: "skipped", payload: fill as unknown as Record<string, unknown> });
    return fill;
  }

  const screen = await assessSwap(input.mint, fetch, new Date(), input.env);
  const gate = enforceSecurityVeto({
    userId: input.userId,
    mint: input.mint,
    env: input.env,
    screen,
    rules: deskRules,
    walletSol: input.simulatedWalletSol,
    proposedAmountSol: deskAmountSol,
    openNotionalSol: input.openNotionalSol ?? 0,
    openPositions: input.openPositions ?? 0,
    realizedPnlDaySol: input.realizedPnlDaySol ?? 0,
    platformId: input.platformId || "simulate",
    requireScreen: true,
    estimatedLiquidityUsd: market.liquidityUsd,
    estimatedSlippageBps: market.slippageBps,
    estimatedNetworkFeeSol: market.networkFeeSol,
    estimatedTradingFeeSol: market.tradingFeeSol,
  });
  if (!gate.allowed || (!screen.allowed && screen.kind === "buy")) {
    const fill: PaperFill = {
      id: randomUUID(),
      at: new Date().toISOString(),
      mint: input.mint,
      side: "buy",
      amountSol: deskAmountSol,
      simulatedPriceUsd: screen.priceUsd,
      status: "skipped",
      note: gate.allowed
        ? `SyNScan blocked paper buy: ${screen.note}`
        : `Security veto: ${gate.detail}`,
    };
    await appendAlexisAudit(input.env, { userId: input.userId, kind: "skipped", payload: { ...fill, veto: gate } as unknown as Record<string, unknown> });
    return fill;
  }

  const fill: PaperFill = {
    id: randomUUID(),
    at: new Date().toISOString(),
    mint: input.mint,
    side: "buy",
    amountSol: deskAmountSol,
    simulatedPriceUsd: screen.priceUsd,
    status: "paper_fill",
    note: `Paper fill only. Simulated entry cost includes estimated fees ${market.networkFeeSol + market.tradingFeeSol} SOL and slippage ${market.slippageBps} bps against measured liquidity $${market.liquidityUsd}. PnL is not claimed until an exit price is observed. ${copyNote} ${promoteNote} ${market.note} ${lockdown.note} SyNScan: ${screen.note}`,
  };
  await appendAlexisAudit(input.env, { userId: input.userId, kind: "paper", payload: fill as unknown as Record<string, unknown> });
  return fill;
}
