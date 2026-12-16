/**
 * Persistent Alexis worker contracts — separate from the SyNexus frontend.
 * Background trading must not depend on an open browser or mobile app.
 * Workers stay in simulation/idle; live Vanguard never auto-arms.
 */
import { alexisPantheonFeatureEnabled } from "../featureFlag.js";
import { liveLockdownSnapshot } from "../liveLockdown.js";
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
  liveWorkersArmed: false;
  simulationMode: true;
  featureEnabled: boolean;
  lockdown: ReturnType<typeof liveLockdownSnapshot>;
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
    detail: "Simulation heartbeats when Pantheon surface enabled (default on; set ALEXIS_PANTHEON_ENABLED=false to stop)",
  },
  {
    id: "alexis-recon",
    role: "Recon Division market intelligence (read-only)",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Read-only market discovery worker",
  },
  {
    id: "alexis-oracle",
    role: "Oracle qualify gate (paper handoff)",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Paper qualify; idle when published wallet stats are empty",
  },
  {
    id: "alexis-aegis",
    role: "Aegis risk + capital desk",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Enforces customer rules and 50% hard ceiling on simulated balances",
  },
  {
    id: "alexis-vanguard",
    role: "Vanguard paper execution desk",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Paper fills only — live submits never auto-started under Olympus lockdown",
  },
  {
    id: "alexis-reconcile",
    role: "Order reconciliation + audit log",
    status: "stopped",
    lastHeartbeatAt: null,
    detail: "Verifies paper fills; stops new trades on stale data or failed validation",
  },
];

export function workerRuntimeSnapshot(
  env: Record<string, string | undefined> = process.env,
): WorkerRuntimeSnapshot {
  const feature = alexisPantheonFeatureEnabled(env);
  const lockdown = liveLockdownSnapshot(env);
  const persistence = persistenceMode(env);
  const heartbeatAt = feature ? new Date().toISOString() : null;
  if (feature) {
    void enqueueAlexisJob(env, { kind: "heartbeat", payload: { at: heartbeatAt, simulation: true } });
  }
  return {
    frontendIndependent: true,
    durableQueue: persistence === "durable-supabase" ? "postgres" : "process-local-pending",
    persistence,
    liveWorkersArmed: false,
    simulationMode: true,
    featureEnabled: feature,
    lockdown,
    workers: workers.map((w) => ({
      ...w,
      status: feature ? "idle" : "stopped",
      lastHeartbeatAt: feature ? heartbeatAt : null,
      detail: feature
        ? w.id === "alexis-vanguard"
          ? "Feature on — Vanguard idle in paper mode. Live execution hard-off; restart cannot arm live workers."
          : "Feature flag on — simulation worker idle; no live customer execution."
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
      "paper-qualify-handoff",
      "olympus-live-lockdown",
    ],
    note: "Persistent workers are frontend-independent and simulation-safe. Live trading is NOT armed. Restart/deploy cannot activate live workers while Olympus hard-off is true.",
  };
}

/** Paper desk loop updates worker heartbeats without arming live execution. */
export function markPaperDeskWorkers(
  status: "idle" | "running" | "degraded",
  detail: string,
): void {
  const at = new Date().toISOString();
  for (const worker of workers) {
    if (worker.id === "alexis-vanguard" || worker.id === "alexis-recon" || worker.id === "alexis-reconcile" || worker.id === "alexis-orchestrator") {
      worker.status = status;
      worker.lastHeartbeatAt = at;
      worker.detail = `${detail} Live hard-off remains engaged.`;
    }
  }
}
