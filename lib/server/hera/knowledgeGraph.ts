/**
 * Lightweight market knowledge graph (in-memory, optional durable later).
 * Nodes: mint / venue / risk_tag / lesson. Edges are typed and never invent fills.
 */
export type KgNodeType = "mint" | "venue" | "risk_tag" | "lesson" | "sentinel";
export type KgEdgeType = "screened_by" | "traded_on" | "tagged" | "taught_in" | "monitored_by";

export type KgNode = { id: string; type: KgNodeType; label: string; meta?: Record<string, unknown> };
export type KgEdge = { from: string; to: string; type: KgEdgeType; at: string };

const nodes = new Map<string, KgNode>();
const edges: KgEdge[] = [];

export function upsertKgNode(node: KgNode): void {
  nodes.set(node.id, node);
}

export function addKgEdge(edge: Omit<KgEdge, "at"> & { at?: string }): void {
  edges.push({ ...edge, at: edge.at ?? new Date().toISOString() });
  if (edges.length > 2_000) edges.splice(0, edges.length - 2_000);
}

export function recordMintScreen(mint: string, sentinelId: string, reasons: string[]): void {
  upsertKgNode({ id: `mint:${mint}`, type: "mint", label: mint.slice(0, 8) + "…" });
  upsertKgNode({ id: `sentinel:${sentinelId}`, type: "sentinel", label: sentinelId });
  addKgEdge({ from: `mint:${mint}`, to: `sentinel:${sentinelId}`, type: "screened_by" });
  for (const reason of reasons.slice(0, 8)) {
    const tag = `risk:${reason}`;
    upsertKgNode({ id: tag, type: "risk_tag", label: reason });
    addKgEdge({ from: `mint:${mint}`, to: tag, type: "tagged" });
  }
}

export function knowledgeGraphSnapshot() {
  return {
    nodeCount: nodes.size,
    edgeCount: edges.length,
    nodes: [...nodes.values()].slice(0, 100),
    edges: edges.slice(-100),
    durability: "process-local" as const,
    note: "In-memory knowledge graph for research/sentinel linkage. Not a trading signal. Durable export via Alexis audit when DB present (Phase 4).",
  };
}

/** Export a compact lesson edge for Alexis controlled learning (no invented fills). */
export function recordPaperLessonNode(userId: string, lesson: string): void {
  const id = `lesson:${userId}:${Date.now()}`;
  upsertKgNode({ id, type: "lesson", label: lesson.slice(0, 80), meta: { userId, simulationOnly: true } });
  addKgEdge({ from: id, to: `sentinel:alexis`, type: "taught_in" });
}
