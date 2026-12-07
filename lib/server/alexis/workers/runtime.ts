/**
 * Persistent Alexis worker contracts — separate from the SyNexus frontend.
 * Background trading must not depend on an open browser or mobile app.
 * Workers stay disabled until feature flags + owner approval enable them.
 */
import { alexisPantheonFeatureEnabled } from "../featureFlag.js";
import { alexisLiveTradingEnabled } from "../liveGate.js";
import { gatewayLiveEnabled } from "../../tradingGateway/credentials.js";
import { persistenceMode } from "../persistence.js";
import { enqueueAlexisJob } from "../jobQueue.js";

export type WorkerHealth = {
  id: string;
  role: string;
  status: "stopped" | "idle" | "running" | "degraded" | "emergency_stop";
  lastHeartbeatAt: string | null;
  detail: string;
};

export type WorkerRuntimeSnapshot = {
  frontendIndependent: true;
  durableQueue: "postgres" | "process-local-pending";
  persistence: "durable-supabase" | "process-local-fallback";
  liveWorkersArmed: boolean;
  featureEnabled: boolean;
  workers: WorkerHealth[];
  capabilities: string[];
  note: string;
};

const workers: WorkerHealth[] = [
  {
    id: "alexis-orchestrator",
    role: "Central Myrmidon orchestration + duplicate-order prevention",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Starts only when ALEXIS_PANTHEON_ENABLED=true",
  },
  {
    id: "alexis-recon",
    role: "Recon Division market intelligence (read-only)",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Read-only market discovery worker",
  },
  {
    id: "alexis-aegis",
    role: "Aegis risk + capital desk",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Enforces customer rules and 50% hard ceiling",
  },
  {
    id: "alexis-vanguard",
    role: "Vanguard authorized execution",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Live submits require live gates + customer auth — currently never auto-started",
  },
  {
    id: "alexis-reconcile",
    role: "Order reconciliation + audit log",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Verifies fills; stops new trades on stale data or failed validation",
  },
];

export function workerRuntimeSnapshot(
  env: Record<string, string | undefined> = process.env,
): WorkerRuntimeSnapshot {
  const feature = alexisPantheonFeatureEnabled(env);
  const live = alexisLiveTradingEnabled(env) && gatewayLiveEnabled(env);
  const persistence = persistenceMode(env);
  if (feature) {
    void enqueueAlexisJob(env, { kind: "heartbeat", payload: { at: new Date().toISOString() } });
  }
  return {
    frontendIndependent: true,
    durableQueue: persistence === "durable-supabase" ? "postgres" : "process-local-pending",
    persistence,
    liveWorkersArmed: false,
    featureEnabled: feature,
    workers: workers.map((w) => ({
      ...w,
      status: feature ? (w.id === "alexis-vanguard" && !live ? "idle" : "idle") : "stopped",
      detail: feature
        ? live && w.id === "alexis-vanguard"
          ? "Feature on but live Vanguard still requires owner testing approval before customer live trading."
          : "Feature flag on — worker idle; no live customer execution claimed."
        : w.detail,
    })),
    capabilities: [
      "duplicate-order-prevention",
      "rate-limit-management",
      "connection-recovery-hooks",
      "stale-market-data-detection",
      "transaction-verification",
      "agent-health-monitoring",
      "emergency-shutdown",
      "audit-logs",
      "feature-flags-and-rollback",
    ],
    note: "Persistent workers are scaffolded and frontend-independent. Live trading is NOT claimed complete. Do not enable customer live trading until owner approves testing and legal/platform review.",
  };
}
