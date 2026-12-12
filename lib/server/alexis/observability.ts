/**
 * Alexis / Myrmidon observability snapshot (Phase 4).
 * Read-only health for operators — never arms live trading.
 */
import { liveLockdownSnapshot } from "./liveLockdown.js";
import { buildMyrmidonHealthSnapshot } from "./myrmidon/health.js";
import { inspectAllSpecialists } from "./myrmidon/specialists.js";
import { workerRuntimeSnapshot } from "./workers/runtime.js";
import { persistenceMode } from "./persistence.js";
import { buildSandboxCatalog } from "../tradingGateway/sandboxCatalog.js";
import { knowledgeGraphSnapshot } from "../hera/knowledgeGraph.js";
import { routeAlexisModel } from "./modelRouter.js";

export function alexisObservabilitySnapshot(
  env: Record<string, string | undefined> = process.env,
) {
  const health = buildMyrmidonHealthSnapshot();
  const specialists = inspectAllSpecialists();
  const workers = workerRuntimeSnapshot(env);
  const sandbox = buildSandboxCatalog(env);
  const kg = knowledgeGraphSnapshot();
  return {
    at: new Date().toISOString(),
    simulationOnly: true as const,
    lockdown: liveLockdownSnapshot(env),
    persistence: persistenceMode(env),
    legion: health.totals,
    specialistInspection: specialists.counts,
    workers: {
      liveWorkersArmed: workers.liveWorkersArmed,
      featureEnabled: workers.featureEnabled,
      durableQueue: workers.durableQueue,
    },
    sandboxVenues: sandbox.venues.map((v) => ({
      id: v.id,
      paperReady: v.paperReady,
      liveReady: v.liveReady,
      verification: v.verification,
    })),
    knowledgeGraph: { nodeCount: kg.nodeCount, edgeCount: kg.edgeCount },
    modelRoutingSample: routeAlexisModel("briefing", env),
    note: "Observability only. Live trading remains hard-off under Olympus.",
  };
}
