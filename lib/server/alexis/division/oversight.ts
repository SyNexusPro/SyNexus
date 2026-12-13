/**
 * Hera executive oversight from recorded system state.
 * Does not invent market facts. Does not speak or play audio.
 */
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";
import { journalEntries, journalIntegrityOk, separatePerformance } from "./journal.js";
import { freezeSnapshot } from "./freeze.js";
import { FIVE_AGENT_POLICY_VERSION } from "./permissions.js";
import { lastProviderProbe, providerPresence } from "../../intelligence/providerLayer.js";
import { reservationCount } from "./reservations.js";
import { spotterMonitorStatus } from "./spotterMonitor.js";
import { listSharedSnapshots } from "./sharedIntel.js";
import { listPaperPositions } from "./paperPositions.js";
import { simulatedLedger } from "./orderOperator.js";
import { readAgentMessages } from "./agentBus.js";

type Env = Record<string, string | undefined>;

export function alexisOversightSnapshot(env: Env = process.env) {
  const entries = journalEntries();
  const opportunities = entries.filter((entry) => entry.kind === "opportunity" && entry.payload.duplicate !== true);
  const rejections = entries.filter((entry) => entry.kind === "rejection" || entry.kind === "security_veto");
  const providers = lastProviderProbe() ?? providerPresence(env);
  return {
    hera: {
      role: "executive",
      oversight: "Hera may explain Alexis operational intelligence from recorded data.",
      mayPlaceOrders: false,
      mayOverrideVeto: false,
    },
    alexis: {
      role: "trading commander",
      simulationOnly: true,
      liveExecutionHardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
      policyVersion: FIVE_AGENT_POLICY_VERSION,
      monitoring: opportunities.slice(-12).map((entry) => ({
        decisionId: entry.decisionId,
        mint: entry.payload.mint ?? null,
        chain: entry.payload.chain ?? null,
        at: entry.at,
      })),
    },
    pipeline: {
      opportunities: opportunities.length,
      rejections: rejections.map((entry) => ({
        decisionId: entry.decisionId,
        reason: entry.payload.reason ?? entry.payload.vetoes ?? null,
        at: entry.at,
        kind: entry.kind,
      })),
      approvals: entries.filter((entry) => entry.kind === "approval").length,
      securityWarnings: entries.filter((entry) => entry.kind === "security_veto").length,
      pendingReservations: reservationCount(),
      transactionAttempts: entries.filter((entry) => entry.kind === "transaction_attempt").length,
    },
    providers,
    freeze: freezeSnapshot(),
    performance: {
      ...separatePerformance(),
      disclaimer: "Simulated results are not wallet performance and do not guarantee profit.",
    },
    journal: {
      entries: entries.length,
      integrity: journalIntegrityOk(),
      appendOnly: true,
    },
    baseline: {
      branch: "baseline/synexus-verified-20261211",
      tag: "baseline/synexus-verified-20261211",
      forwardOnly: true,
      productionDeployed: false,
    },
    monitor: spotterMonitorStatus(),
    sharedIntelligence: listSharedSnapshots().map((row) => ({
      chain: row.chain,
      mint: row.mint,
      symbol: row.symbol,
      observedAt: row.observedAt,
      signals: row.signals,
      missingMarketData: row.missingMarketData,
      inactiveMarket: row.inactiveMarket,
    })),
    positions: listPaperPositions(),
    operator: simulatedLedger().map((row) => ({
      submissionId: row.submissionId,
      decisionId: row.decisionId,
      mint: row.mint,
      simulated: row.simulated,
      live: row.live,
    })),
    agentMessages: readAgentMessages().slice(-20),
    version: "1.5",
  };
}

export function heraAlexisOversightText(env: Env = process.env): string {
  const snap = alexisOversightSnapshot(env);
  const monitoring = snap.alexis.monitoring.length
    ? snap.alexis.monitoring.map((row) => `${row.chain}:${row.mint}`).join(", ")
    : "no recorded opportunities in this process";
  const failed = snap.providers.filter((row) => row.status === "unavailable" || row.status === "quota" || row.status === "missing");
  const live = snap.providers.filter((row) => row.status === "live").map((row) => row.upstream);
  return [
    `Alexis oversight from recorded system data.`,
    `Monitoring: ${monitoring}.`,
    `Opportunities recorded: ${snap.pipeline.opportunities}.`,
    `Rejections recorded: ${snap.pipeline.rejections.length}.`,
    `Security vetoes recorded: ${snap.pipeline.securityWarnings}.`,
    `Providers live in the last probe: ${live.length ? live.join(", ") : "none verified live in this process"}.`,
    `Providers missing, unavailable, or quota-limited: ${failed.length ? failed.map((row) => `${row.upstream}:${row.status}`).join(", ") : "none recorded"}.`,
    `Freeze active: ${snap.freeze.frozen ? snap.freeze.reasons.join(", ") : "no"}.`,
    `Pending capital reservations: ${snap.pipeline.pendingReservations}.`,
    `Simulated outcomes: ${snap.performance.simulatedCount}. Verified wallet outcomes: ${snap.performance.walletCount}.`,
    `Journal entries: ${snap.journal.entries}. Integrity: ${snap.journal.integrity ? "intact" : "broken"}.`,
    `Live execution hard-off: ${snap.alexis.liveExecutionHardOff ? "yes" : "no"}.`,
    `Policy ${snap.alexis.policyVersion}. Baseline ${snap.baseline.tag}.`,
    `Spotter monitor running: ${snap.monitor.running ? "yes" : "no"}. Cycles: ${snap.monitor.cycles}.`,
    `Shared snapshots: ${snap.sharedIntelligence.length}.`,
    `Paper positions: ${snap.positions.length}.`,
    `Simulated operator submissions: ${snap.operator.length}.`,
  ].join(" ");
}
