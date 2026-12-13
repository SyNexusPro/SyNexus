/**
 * Order Operator simulation.
 * Accepts only an approved paper ticket, validates instructions, simulates,
 * and reconciles against the simulated ledger. Never signs or broadcasts.
 * Success is not reported without matching simulated evidence.
 */
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";
import { assertRoleMay } from "./permissions.js";
import { appendJournal } from "./journal.js";
import { newSubmissionsAllowed } from "./freeze.js";
import { publishAgentMessage } from "./agentBus.js";

export type SimulatedOrder = {
  decisionId: string;
  revision: number;
  mint: string;
  amountSol: number;
  recipient: string;
  allowedRecipient: string;
  programIds: string[];
  allowedPrograms: string[];
  instructionHash: string;
  approvedInstructionHash: string;
  maxAuthorizedDebit: number;
  minimumAcceptableOutput: number;
  quotedOutput: number | null;
  expiresAt: string;
  approved: boolean;
  signingMaterialPresent?: boolean;
};

export type SimulatedLedgerRow = {
  submissionId: string;
  decisionId: string;
  mint: string;
  amountSol: number;
  output: number;
  simulated: true;
  live: false;
};

const submissions = new Map<string, SimulatedLedgerRow>();
const byDecision = new Set<string>();

export function resetOrderOperatorForTests() {
  submissions.clear();
  byDecision.clear();
}

export function simulatedLedger(): SimulatedLedgerRow[] {
  return [...submissions.values()];
}

export function simulateApprovedOrder(order: SimulatedOrder, now = new Date()): {
  ok: boolean;
  status: "rejected" | "simulated" | "reconciled";
  reason: string;
  successClaimed: boolean;
  liveSubmitted: false;
  submissionId: string | null;
} {
  const deny = (reason: string) => ({
    ok: false,
    status: "rejected" as const,
    reason,
    successClaimed: false,
    liveSubmitted: false as const,
    submissionId: null,
  });
  if (!assertRoleMay("operator", "simulate").ok) return deny("Order Operator cannot simulate this request.");
  if (assertRoleMay("operator", "sign").ok || assertRoleMay("operator", "submit").ok) {
    return deny("Signing and live submission must remain denied.");
  }
  if (!ALEXIS_LIVE_EXECUTION_HARD_OFF) return deny("Live execution hard-off is required for this simulation path.");
  if (!newSubmissionsAllowed()) return deny("New submissions are frozen.");
  if (!order.approved) return deny("Order Operator accepts only an approved ticket.");
  if (order.signingMaterialPresent) return deny("Signing credentials must stay outside AI agents.");
  if (Date.parse(order.expiresAt) <= now.getTime()) return deny("Quote has expired.");
  if (order.instructionHash !== order.approvedInstructionHash) return deny("Transaction instructions changed after approval.");
  if (order.recipient !== order.allowedRecipient) return deny("Transaction recipient is not authorized.");
  if (order.programIds.some((program) => !order.allowedPrograms.includes(program))) {
    return deny("Transaction includes a program that is not permitted.");
  }
  if (!(order.amountSol > 0) || order.amountSol > order.maxAuthorizedDebit) {
    return deny("Amount exceeds the maximum authorized debit.");
  }
  if (order.quotedOutput == null || order.quotedOutput < order.minimumAcceptableOutput) {
    return deny("Simulated output is below the minimum acceptable output.");
  }
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(order.mint) && !/^0x[a-fA-F0-9]{40}$/.test(order.mint)) {
    return deny("Token address is not a verified mint or contract.");
  }
  if (byDecision.has(order.decisionId)) return deny("Duplicate submission was prevented.");

  const submissionId = `sim_${order.decisionId}_${order.revision}`;
  const row: SimulatedLedgerRow = {
    submissionId,
    decisionId: order.decisionId,
    mint: order.mint,
    amountSol: order.amountSol,
    output: order.quotedOutput,
    simulated: true,
    live: false,
  };
  submissions.set(submissionId, row);
  byDecision.add(order.decisionId);
  appendJournal({
    kind: "transaction_attempt",
    decisionId: order.decisionId,
    simulated: true,
    payload: { submissionId, simulated: true, signed: false, live: false },
  });
  publishAgentMessage({
    from: "operator",
    to: "alexis",
    topic: "simulation",
    mint: order.mint,
    body: `Simulated submission ${submissionId}. No signature was requested.`,
  });

  const evidence = submissions.get(submissionId);
  if (!evidence || evidence.decisionId !== order.decisionId || evidence.mint !== order.mint || evidence.amountSol !== order.amountSol) {
    return {
      ok: false,
      status: "simulated",
      reason: "Simulated submission could not be reconciled against ledger evidence.",
      successClaimed: false,
      liveSubmitted: false,
      submissionId,
    };
  }
  appendJournal({
    kind: "trade_outcome",
    decisionId: order.decisionId,
    simulated: true,
    payload: { submissionId, reconciled: true, walletFill: false, simulated: true },
  });
  return {
    ok: true,
    status: "reconciled",
    reason: "Simulated order reconciled against the paper ledger. This is not a wallet fill.",
    successClaimed: false,
    liveSubmitted: false,
    submissionId,
  };
}

export function reconcileSimulatedSubmission(submissionId: string): {
  ok: boolean;
  reason: string;
  successClaimed: boolean;
} {
  const row = submissions.get(submissionId);
  if (!row) return { ok: false, reason: "No simulated ledger evidence exists for this submission.", successClaimed: false };
  return {
    ok: true,
    reason: "Simulated ledger evidence matches the recorded submission.",
    successClaimed: false,
  };
}
