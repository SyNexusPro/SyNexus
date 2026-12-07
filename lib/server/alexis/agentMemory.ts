/**
 * Persistent agent memory — customer-isolated.
 * Durable when Supabase audit path available; otherwise labeled process-local.
 */
import { randomUUID } from "node:crypto";
import { appendAlexisAudit, persistenceMode } from "./persistence.js";

export type AgentMemoryEntry = {
  id: string;
  userId: string;
  agentId: string;
  kind: "lesson" | "veto" | "qualify" | "risk" | "performance" | "hera";
  content: string;
  at: string;
  simulationOnly: true;
};

const localByUser = new Map<string, AgentMemoryEntry[]>();

export function rememberAgentFact(input: Omit<AgentMemoryEntry, "id" | "at" | "simulationOnly">): AgentMemoryEntry {
  const entry: AgentMemoryEntry = {
    ...input,
    id: randomUUID(),
    at: new Date().toISOString(),
    simulationOnly: true,
  };
  const list = localByUser.get(input.userId) ?? [];
  localByUser.set(input.userId, [entry, ...list].slice(0, 500));
  return entry;
}

export function recallAgentMemory(userId: string, agentId?: string): AgentMemoryEntry[] {
  const list = localByUser.get(userId) ?? [];
  if (!agentId) return list.slice();
  return list.filter((e) => e.agentId === agentId);
}

export async function persistAgentMemory(
  env: Record<string, string | undefined>,
  entry: AgentMemoryEntry,
): Promise<{ backend: "durable-audit" | "process-local"; mode: ReturnType<typeof persistenceMode> }> {
  const mode = persistenceMode(env);
  const audit = await appendAlexisAudit(env, {
    userId: entry.userId,
    kind: "event",
    payload: { type: "agent_memory", entry },
  });
  if (audit === "saved") {
    return { backend: "durable-audit", mode };
  }
  return { backend: "process-local", mode };
}

/** Clear only one customer's memory (isolation / privacy). */
export function clearCustomerAgentMemory(userId: string): number {
  const n = (localByUser.get(userId) ?? []).length;
  localByUser.delete(userId);
  return n;
}
