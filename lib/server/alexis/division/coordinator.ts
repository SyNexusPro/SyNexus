/**
 * Connects the five Alexis roles through shared snapshots.
 * Spotter detection is handed to Researcher, Challenger, Risk Manager, and Order Operator
 * through the existing permissioned pipeline. Discovery still cannot approve or execute.
 */
import { readSharedSnapshot } from "./sharedIntel.js";
import { publishAgentMessage, readAgentMessages } from "./agentBus.js";
import { reviewTradeTicket, type SecurityEvidence, type TradeTicket, type TradeTicketInput } from "./pipeline.js";
import { simulateApprovedOrder } from "./orderOperator.js";
import type { CustomerTradingRules } from "../riskEngine.js";

export function coordinateSharedOpportunity(input: {
  chain: string;
  mint: string;
  decisionId: string;
  security: SecurityEvidence;
  amountSol: number;
  walletSol: number;
  /** Open paper notional already deployed — Aegis half-wallet ceiling uses this. */
  openNotionalSol?: number;
  openPositions?: number;
  /** Paper desk user — defaults to owner-paper for tests. */
  userId?: string;
  /** Session risk rules — required for $1000-scale paper sizes (defaults cap at 0.5 SOL). */
  rules?: Partial<CustomerTradingRules>;
  now?: Date;
}): { ok: boolean; reason: string; ticket: TradeTicket | null; messages: number } {
  const snapshot = readSharedSnapshot(input.chain, input.mint);
  if (!snapshot) return { ok: false, reason: "No shared market snapshot is available.", ticket: null, messages: 0 };
  publishAgentMessage({
    from: "researcher",
    to: "challenger",
    topic: "research",
    mint: input.mint,
    body: `Research received shared snapshot observedAt=${snapshot.observedAt} sources=${snapshot.sources.length}`,
  });
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + 60_000).toISOString();
  const evidence = snapshot.sources
    .filter((row) => row.priceUsd != null || row.liquidityUsd != null || row.status === "missing" || row.status === "inactive")
    .map((row) => ({
      source: row.source,
      upstream: row.upstream,
      observedAt: row.observedAt,
      priceUsd: row.priceUsd,
      liquidityUsd: row.liquidityUsd,
      volumeUsd: row.volumeUsd,
      uniqueTraders: null,
      buyPressure: row.buys != null && row.sells != null && row.buys + row.sells > 0 ? row.buys / (row.buys + row.sells) : null,
      missing: row.status === "missing" || row.status === "unavailable",
      inactive: row.status === "inactive",
    }));
  const ticketInput: TradeTicketInput = {
    decisionId: input.decisionId,
    revision: 1,
    userId: input.userId?.trim() || "owner-paper",
    chain: input.chain,
    mint: input.mint,
    symbol: snapshot.symbol || input.mint,
    evidence,
    security: input.security,
    entryQuote: {
      side: "buy",
      inAmount: input.amountSol,
      outAmount: 1000,
      quotedSize: input.amountSol,
      slippageBps: 20,
      feeSol: 0.001,
      expiresAt,
      instructionHash: `entry-${input.decisionId}`,
      recipient: "paper-recipient",
      programIds: ["simulate"],
    },
    exitQuote: {
      side: "sell",
      inAmount: 1000,
      outAmount: 0.04,
      quotedSize: input.amountSol,
      slippageBps: 25,
      feeSol: 0.001,
      expiresAt,
      instructionHash: `exit-${input.decisionId}`,
      recipient: "paper-recipient",
      programIds: ["simulate"],
    },
    intendedSize: input.amountSol,
    amountSol: input.amountSol,
    walletSol: input.walletSol,
    openNotionalSol: Math.max(0, input.openNotionalSol ?? 0),
    openPositions: Math.max(0, input.openPositions ?? 0),
    realizedPnlDaySol: 0,
    realizedPnlWeekSol: 0,
    rules: input.rules,
    now,
    allowedRecipient: "paper-recipient",
  };
  const ticket = reviewTradeTicket(ticketInput);
  if (ticket.state === "RECONCILED") {
    publishAgentMessage({
      from: "challenger",
      to: "risk",
      topic: "veto",
      mint: input.mint,
      body: "Challenger recorded no mandatory veto for this paper ticket.",
    });
    simulateApprovedOrder({
      decisionId: `${input.decisionId}-operator`,
      revision: 1,
      mint: input.mint,
      amountSol: input.amountSol,
      recipient: "paper-recipient",
      allowedRecipient: "paper-recipient",
      programIds: ["simulate"],
      allowedPrograms: ["simulate", "jupiter"],
      instructionHash: `entry-${input.decisionId}`,
      approvedInstructionHash: `entry-${input.decisionId}`,
      maxAuthorizedDebit: input.amountSol + 0.001,
      minimumAcceptableOutput: 1,
      quotedOutput: 1000,
      expiresAt,
      approved: true,
    }, now);
  }
  return {
    ok: ticket.state === "RECONCILED",
    reason: ticket.rejection || `Ticket state ${ticket.state}.`,
    ticket,
    messages: readAgentMessages().length,
  };
}
