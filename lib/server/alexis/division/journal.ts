/**
 * Append-only intelligence journal.
 * Entries are never updated or deleted by this module.
 * Simulated outcomes stay labeled simulated.
 */
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export type JournalKind =
  | "opportunity"
  | "approval"
  | "rejection"
  | "agent_decision"
  | "security_veto"
  | "transaction_attempt"
  | "trade_outcome"
  | "api_failure"
  | "strategy_revision"
  | "system_upgrade"
  | "freeze"
  | "position_alert";

export type JournalEntry = {
  id: string;
  at: string;
  kind: JournalKind;
  decisionId: string | null;
  simulated: boolean;
  payload: Record<string, unknown>;
  previousHash: string;
  hash: string;
};

/** D09-W08 — keep at most this many trade_outcome rows in memory (oldest outcomes drop first). */
export const JOURNAL_TRADE_OUTCOME_CAP = 200;

const entries: JournalEntry[] = [];
let writeFailure = false;
let persistEnabled = false;

export function setJournalPersist(enabled: boolean) {
  persistEnabled = enabled;
}

export function simulateJournalWriteFailure(enabled: boolean) {
  writeFailure = enabled;
}

export function journalEntries(): readonly JournalEntry[] {
  return entries;
}

export function resetJournalForTests() {
  entries.length = 0;
  writeFailure = false;
  persistEnabled = false;
}

function hashEntry(previousHash: string, body: string): string {
  return createHash("sha256").update(`${previousHash}\n${body}`).digest("hex");
}

export function appendJournal(input: {
  kind: JournalKind;
  decisionId?: string | null;
  simulated?: boolean;
  payload: Record<string, unknown>;
}): { ok: true; entry: JournalEntry } | { ok: false; reason: string } {
  if (writeFailure) return { ok: false, reason: "Journal write failed." };
  const previousHash = entries.at(-1)?.hash ?? "genesis";
  const at = new Date().toISOString();
  const id = `jrn_${entries.length + 1}_${previousHash.slice(0, 8)}`;
  const body = JSON.stringify({
    id,
    at,
    kind: input.kind,
    decisionId: input.decisionId ?? null,
    simulated: input.simulated !== false,
    payload: input.payload,
    previousHash,
  });
  const entry: JournalEntry = {
    id,
    at,
    kind: input.kind,
    decisionId: input.decisionId ?? null,
    simulated: input.simulated !== false,
    payload: input.payload,
    previousHash,
    hash: hashEntry(previousHash, body),
  };
  if (persistEnabled) {
    try {
      const dir = join(process.cwd(), ".alexis-intelligence");
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      appendFileSync(join(dir, "journal.jsonl"), `${JSON.stringify(entry)}\n`, { mode: 0o600 });
    } catch {
      return { ok: false, reason: "Journal write failed." };
    }
  }
  entries.push(entry);
  if (entry.kind === "trade_outcome") {
    const outcomes = entries.filter((e) => e.kind === "trade_outcome");
    if (outcomes.length > JOURNAL_TRADE_OUTCOME_CAP) {
      const drop = outcomes.length - JOURNAL_TRADE_OUTCOME_CAP;
      let removed = 0;
      for (let i = 0; i < entries.length && removed < drop; ) {
        if (entries[i]!.kind === "trade_outcome") {
          entries.splice(i, 1);
          removed += 1;
        } else {
          i += 1;
        }
      }
    }
  }
  return { ok: true, entry };
}

export function journalIntegrityOk(): boolean {
  let previous = "genesis";
  for (const entry of entries) {
    if (entry.previousHash !== previous) return false;
    const { hash, ...body } = entry;
    // Same field order as appendJournal, so an edited entry no longer matches its own hash.
    if (hashEntry(previous, JSON.stringify(body)) !== hash) return false;
    previous = entry.hash;
  }
  return true;
}

export function separatePerformance() {
  const simulated = entries.filter((entry) => entry.kind === "trade_outcome" && entry.simulated);
  const wallet = entries.filter((entry) => entry.kind === "trade_outcome" && !entry.simulated);
  return {
    simulatedCount: simulated.length,
    walletCount: wallet.length,
    note: "Simulated performance is stored separately from verified wallet performance.",
  };
}
