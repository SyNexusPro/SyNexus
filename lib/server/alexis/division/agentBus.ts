/**
 * Permissioned messages between the five Alexis roles.
 * A role may publish only the intelligence it is allowed to produce.
 */
import { assertRoleMay, type DivisionRole } from "./permissions.js";
import { appendJournal } from "./journal.js";

export type AgentMessage = {
  at: string;
  from: DivisionRole;
  to: DivisionRole | "alexis" | "hera";
  topic: "detection" | "research" | "veto" | "risk" | "simulation" | "status";
  mint: string | null;
  body: string;
};

const messages: AgentMessage[] = [];

const TOPIC_ACTION = {
  detection: "detect",
  research: "verify",
  veto: "veto",
  risk: "size",
  simulation: "simulate",
  status: "detect",
} as const;

export function publishAgentMessage(input: Omit<AgentMessage, "at">): { ok: boolean; reason: string | null } {
  const action = TOPIC_ACTION[input.topic];
  if (input.topic !== "status") {
    const permission = assertRoleMay(input.from, action);
    if (!permission.ok) return { ok: false, reason: permission.reason };
  }
  const message = { ...input, at: new Date().toISOString() };
  messages.push(message);
  if (messages.length > 400) messages.shift();
  appendJournal({
    kind: "agent_decision",
    simulated: true,
    payload: { from: message.from, to: message.to, topic: message.topic, mint: message.mint, body: message.body },
  });
  return { ok: true, reason: null };
}

export function readAgentMessages(role?: DivisionRole | "alexis" | "hera"): AgentMessage[] {
  if (!role) return messages.slice();
  return messages.filter((message) => message.to === role || message.from === role);
}

export function resetAgentBusForTests() {
  messages.length = 0;
}
