/**
 * Controlled continuous learning — paper/simulation lessons only.
 * Never invents live PnL. Never raises customer risk limits.
 */
import { rememberAgentFact, recallAgentMemory, persistAgentMemory } from "./agentMemory.js";
import { routeAlexisModel } from "./modelRouter.js";
import { liveLockdownSnapshot } from "./liveLockdown.js";
import { recordPaperLessonNode } from "../hera/knowledgeGraph.js";

export type LearningLesson = {
  id: string;
  userId: string;
  topic: string;
  lesson: string;
  source: "paper_fill" | "skip" | "veto" | "qualify_idle" | "aegis_block" | "hera_report";
  at: string;
  mayRaiseRisk: false;
  simulationOnly: true;
};

export async function recordPaperLesson(input: {
  env: Record<string, string | undefined>;
  userId: string;
  topic: string;
  lesson: string;
  source: LearningLesson["source"];
  agentId?: string;
}): Promise<LearningLesson> {
  const route = routeAlexisModel("learning_summary", input.env);
  const entry = rememberAgentFact({
    userId: input.userId,
    agentId: input.agentId || "D09-W01",
    kind: "lesson",
    content: `[${input.source}] ${input.topic}: ${input.lesson} · route=${route.modelHint}`,
  });
  await persistAgentMemory(input.env, entry);
  recordPaperLessonNode(input.userId, `${input.topic}: ${input.lesson}`);
  return {
    id: entry.id,
    userId: input.userId,
    topic: input.topic,
    lesson: input.lesson,
    source: input.source,
    at: entry.at,
    mayRaiseRisk: false,
    simulationOnly: true,
  };
}

export function summarizeCustomerLearning(userId: string): {
  count: number;
  recent: string[];
  lockdown: ReturnType<typeof liveLockdownSnapshot>;
  note: string;
} {
  const mem = recallAgentMemory(userId);
  return {
    count: mem.length,
    recent: mem.filter((m) => m.kind === "lesson").slice(0, 10).map((m) => m.content),
    lockdown: liveLockdownSnapshot(),
    note: "Learning is paper-audit based, customer-isolated, and cannot raise risk limits.",
  };
}
