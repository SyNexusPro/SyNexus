/**
 * Central Alexis orchestration for The Myrmidon Legion.
 * Prevents conflicting/duplicate trade proposals across specialists.
 * Specialists never independently submit live orders — Alexis alone coordinates.
 */
import { createHash, randomUUID } from "node:crypto";
import { buildMyrmidonRoster, myrmidonCounts, type MyrmidonDivision } from "./inventory.js";

export type OrchestratedProposal = {
  id: string;
  userId: string;
  mint: string;
  side: "buy" | "sell";
  amountSol: number;
  proposedByDivision: MyrmidonDivision;
  status: "queued" | "accepted" | "rejected_duplicate" | "rejected_conflict" | "skipped";
  reason: string;
  createdAt: string;
};

/** Per-customer isolation: proposals never cross userId boundaries. */
const openProposalsByUser = new Map<string, OrchestratedProposal[]>();
const recentFingerprintsByUser = new Map<string, Map<string, number>>();

const DEDUPE_WINDOW_MS = 60_000;

function nowIso() {
  return new Date().toISOString();
}

function fingerprint(userId: string, mint: string, side: string, amountSol: number): string {
  return createHash("sha256")
    .update(`${userId}:${mint}:${side}:${amountSol.toFixed(6)}`)
    .digest("hex")
    .slice(0, 24);
}

export function legionStatus() {
  return {
    ...myrmidonCounts(),
    agents: buildMyrmidonRoster(),
    orchestration: {
      soleExecutor: "Alexis",
      heraRole: "Lead AI of Titan AI — introduce, guide, approve/veto intel; never places member orders",
      alexisRole: "Commander of trading intelligence and execution under Titan AI",
      legionName: "The Myrmidon Legion",
      duplicatePrevention: true,
      conflictPrevention: true,
      agentsMaySubmitOrders: false,
    },
  };
}

export function proposeTrade(input: {
  userId: string;
  mint: string;
  side: "buy" | "sell";
  amountSol: number;
  proposedByDivision: MyrmidonDivision;
}): OrchestratedProposal {
  const userId = input.userId;
  const mint = input.mint.trim();
  const amountSol = Number(input.amountSol) || 0;
  const fp = fingerprint(userId, mint, input.side, amountSol);
  const now = Date.now();

  let recent = recentFingerprintsByUser.get(userId);
  if (!recent) {
    recent = new Map();
    recentFingerprintsByUser.set(userId, recent);
  }
  for (const [key, at] of recent) {
    if (now - at > DEDUPE_WINDOW_MS) recent.delete(key);
  }

  const open = openProposalsByUser.get(userId) ?? [];
  const conflict = open.find(
    (p) => p.status === "queued" && p.mint === mint && p.side !== input.side,
  );
  if (conflict) {
    const rejected: OrchestratedProposal = {
      id: randomUUID(),
      userId,
      mint,
      side: input.side,
      amountSol,
      proposedByDivision: input.proposedByDivision,
      status: "rejected_conflict",
      reason: `Conflicts with open ${conflict.side} proposal ${conflict.id} on the same mint. Alexis will not submit duplicate opposing orders.`,
      createdAt: nowIso(),
    };
    openProposalsByUser.set(userId, [rejected, ...open].slice(0, 100));
    return rejected;
  }

  if (recent.has(fp)) {
    const rejected: OrchestratedProposal = {
      id: randomUUID(),
      userId,
      mint,
      side: input.side,
      amountSol,
      proposedByDivision: input.proposedByDivision,
      status: "rejected_duplicate",
      reason: "Duplicate-order prevention: identical proposal already seen within 60s for this customer.",
      createdAt: nowIso(),
    };
    openProposalsByUser.set(userId, [rejected, ...open].slice(0, 100));
    return rejected;
  }

  recent.set(fp, now);
  const accepted: OrchestratedProposal = {
    id: randomUUID(),
    userId,
    mint,
    side: input.side,
    amountSol,
    proposedByDivision: input.proposedByDivision,
    status: "queued",
    reason: "Accepted into Alexis orchestration queue. Specialists cannot submit independently.",
    createdAt: nowIso(),
  };
  openProposalsByUser.set(userId, [accepted, ...open].slice(0, 100));
  return accepted;
}

export function listProposals(userId: string): OrchestratedProposal[] {
  return openProposalsByUser.get(userId) ?? [];
}

export function resolveProposal(
  userId: string,
  proposalId: string,
  status: "accepted" | "skipped",
  reason: string,
): OrchestratedProposal | null {
  const open = openProposalsByUser.get(userId) ?? [];
  const row = open.find((p) => p.id === proposalId);
  if (!row) return null;
  row.status = status;
  row.reason = reason.slice(0, 500);
  return row;
}
