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
  /** Knowledge version — unverified rows cannot overwrite verified facts with the same key. */
  version: number;
  verified: boolean;
  source: string;
  contentKey?: string;
};

const localByUser = new Map<string, AgentMemoryEntry[]>();

function contentKeyOf(content: string): string {
  return content.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 160);
}

export function rememberAgentFact(
  input: Omit<AgentMemoryEntry, "id" | "at" | "simulationOnly" | "version" | "verified" | "source" | "contentKey"> & {
    verified?: boolean;
    source?: string;
    contentKey?: string;
  },
): AgentMemoryEntry {
  const contentKey = input.contentKey || contentKeyOf(input.content);
  const list = localByUser.get(input.userId) ?? [];
  const existing = list.find((e) => e.contentKey === contentKey && e.agentId === input.agentId);
  if (existing?.verified && input.verified === false) {
    // Do not allow unverified info to overwrite established verified facts.
    return existing;
  }
  const entry: AgentMemoryEntry = {
    userId: input.userId,
    agentId: input.agentId,
    kind: input.kind,
    content: input.content,
    id: randomUUID(),
    at: new Date().toISOString(),
    simulationOnly: true,
    version: (existing?.version ?? 0) + 1,
    verified: Boolean(input.verified),
    source: input.source || input.agentId,
    contentKey,
  };
  const next = [entry, ...list.filter((e) => !(e.contentKey === contentKey && e.agentId === input.agentId))].slice(0, 500);
  localByUser.set(input.userId, next);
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
