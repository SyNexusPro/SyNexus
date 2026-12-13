/**
 * Owner approval ledger for enabling live venue adapters.
 * Approving a proposal never auto-deploys live trading — TITAN_GATEWAY_LIVE_ENABLED
 * and ALEXIS_LIVE_TRADING_ENABLED remain separate hard gates.
 */
import { randomUUID } from "node:crypto";
import type { IntegrationProposal } from "./types.js";

/** Process-local arm state — never shared with the frontend as a secret. */
const armedVenues = new Map<string, { armedAt: string; by: string; note: string }>();
const proposals = new Map<string, IntegrationProposal>();

function nowIso() {
  return new Date().toISOString();
}

export function listArmedVenues(): Array<{ adapterId: string; armedAt: string; by: string; note: string }> {
  return [...armedVenues.entries()].map(([adapterId, row]) => ({ adapterId, ...row }));
}

export function isVenueArmed(adapterId: string): boolean {
  return armedVenues.has(adapterId);
}

export function armVenue(adapterId: string, by: string, note: string): void {
  armedVenues.set(adapterId, { armedAt: nowIso(), by, note: note.slice(0, 400) });
}

export function disarmVenue(adapterId: string): boolean {
  return armedVenues.delete(adapterId);
}

export function createIntegrationProposal(input: {
  adapterId: string;
  title: string;
  reason: string;
  proposedChange: string;
}): IntegrationProposal {
  const proposal: IntegrationProposal = {
    id: randomUUID(),
    adapterId: input.adapterId,
    title: input.title.slice(0, 160),
    reason: input.reason.slice(0, 800),
    proposedChange: input.proposedChange.slice(0, 2000),
    testResult: "pending",
    testDetail: "Awaiting isolated sandbox test.",
    status: "draft",
    createdAt: nowIso(),
    decidedAt: null,
    decidedBy: null,
  };
  proposals.set(proposal.id, proposal);
  return proposal;
}

export function runIsolatedProposalTest(proposalId: string): IntegrationProposal | null {
  const proposal = proposals.get(proposalId);
  if (!proposal) return null;
  // Sandbox: validate proposal shape only — never hits live execution APIs.
  const ok =
    proposal.adapterId.length > 0 &&
    proposal.proposedChange.length > 8 &&
    !/private[_\s-]?key|seed[_\s-]?phrase|mnemonic/i.test(proposal.proposedChange);
  proposal.testResult = ok ? "passed" : "failed";
  proposal.testDetail = ok
    ? "Isolated sandbox checks passed (schema + safety scan). Owner approval still required before any live deploy."
    : "Isolated sandbox failed: proposal empty or references custody secrets.";
  proposal.status = ok ? "awaiting_owner" : "draft";
  return proposal;
}

export function decideProposal(
  proposalId: string,
  decision: "approved" | "rejected",
  by: string,
): IntegrationProposal | null {
  const proposal = proposals.get(proposalId);
  if (!proposal) return null;
  if (proposal.testResult !== "passed" && decision === "approved") {
    proposal.status = "draft";
    proposal.testDetail = "Cannot approve until isolated sandbox test passes.";
    return proposal;
  }
  proposal.status = decision;
  proposal.decidedAt = nowIso();
  proposal.decidedBy = by;
  // Approval arms the venue metadata path only — live env gates still apply.
  if (decision === "approved") {
    armVenue(proposal.adapterId, by, `Approved proposal ${proposal.id}`);
  }
  return proposal;
}

export function listProposals(): IntegrationProposal[] {
  return [...proposals.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
