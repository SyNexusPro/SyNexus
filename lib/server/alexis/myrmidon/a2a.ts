/**
 * Agent-to-agent messages inside the Myrmidon Legion (customer-isolated).
 * Durable when Supabase/job queue is available; otherwise process-local with explicit label.
 */
import { randomUUID } from "node:crypto";
import { enqueueAlexisJob } from "../jobQueue.js";
import { appendAlexisAudit } from "../persistence.js";

export type A2AMessage = {
  id: string;
  userId: string;
  fromAgentId: string;
  toAgentId: string;
  kind: "intel" | "veto" | "qualify" | "capital" | "exit" | "audit" | "command";
  body: string;
  at: string;
};

const localBus = new Map<string, A2AMessage[]>();

export async function sendA2A(
  env: Record<string, string | undefined>,
  input: Omit<A2AMessage, "id" | "at">,
): Promise<{ message: A2AMessage; backend: "postgres-job" | "process-local" | "audit-only" }> {
  const message: A2AMessage = {
    ...input,
    id: randomUUID(),
    at: new Date().toISOString(),
  };
  const list = localBus.get(input.userId) ?? [];
  localBus.set(input.userId, [message, ...list].slice(0, 200));

  const job = await enqueueAlexisJob(env, {
    userId: input.userId,
    kind: "heartbeat",
    payload: { a2a: message },
  });
  await appendAlexisAudit(env, {
    userId: input.userId,
    kind: "event",
    payload: { type: "a2a", message },
  });

  if (job.ok && job.backend === "postgres") return { message, backend: "postgres-job" };
  if (job.ok) return { message, backend: "process-local" };
  return { message, backend: "audit-only" };
}

export function listA2A(userId: string): A2AMessage[] {
  return (localBus.get(userId) ?? []).slice();
}

/** Paper qualify handoff: Recon/Oracle → Aegis without inventing live fills. */
export async function paperQualifyHandoff(
  env: Record<string, string | undefined>,
  userId: string,
  mint: string,
): Promise<A2AMessage[]> {
  const a = await sendA2A(env, {
    userId,
    fromAgentId: "D01-W01",
    toAgentId: "D03-W01",
    kind: "qualify",
    body: `Paper discovery handoff for mint ${mint}. Use published stats only; qualified count may stay 0 until real roster stats exist.`,
  });
  const b = await sendA2A(env, {
    userId,
    fromAgentId: "D03-W01",
    toAgentId: "D07-W01",
    kind: "capital",
    body: `Oracle paper qualify notice for ${mint}. Aegis must enforce fee reserve + 50% ceiling on simulated balances.`,
  });
  const c = await sendA2A(env, {
    userId,
    fromAgentId: "D10-W01",
    toAgentId: "hera",
    kind: "command",
    body: `Hermes report: paper qualify chain ran for ${mint}. No live orders. Hera may veto intel only.`,
  });
  return [a.message, b.message, c.message];
}
