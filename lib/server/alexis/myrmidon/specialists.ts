/**
 * Measurable responsibilities for all 100 Myrmidon specialists.
 * Shared engine / role-on-cycle — not 100 LLM processes.
 */
import { CORPS_DIVISIONS, buildMyrmidonRoster, type MyrmidonDivision } from "./inventory.js";
import { buildMyrmidonHealthSnapshot, type MyrmidonAgentHealth } from "./health.js";

export type SpecialistKpi = {
  id: string;
  myrmidon: MyrmidonDivision;
  responsibility: string;
  kpi: string;
  tools: string[];
  execution: "shared-cycle" | "advisory-only" | "report-only";
  maySubmitOrders: false;
  testable: true;
};

const DIVISION_KPI: Record<string, { kpi: string; tools: string[]; execution: SpecialistKpi["execution"] }> = {
  D01: { kpi: "Wallets discovered with sourced stats only", tools: ["elite/roster"], execution: "shared-cycle" },
  D02: { kpi: "Confirmed tape events latency + integrity", tools: ["elite/tape", "RPC"], execution: "shared-cycle" },
  D03: { kpi: "Qualify gate pass/fail with published PnL only", tools: ["elite/qualify"], execution: "shared-cycle" },
  D04: { kpi: "Security veto precision (honeypot/mint/freeze)", tools: ["buyGate", "GoPlus", "RugCheck"], execution: "advisory-only" },
  D05: { kpi: "Liquidity/impact measurements before size", tools: ["Jupiter quote", "DexScreener"], execution: "advisory-only" },
  D06: { kpi: "Authorized paper submits after all gates", tools: ["paperEngine", "riskEngine"], execution: "shared-cycle" },
  D07: { kpi: "Capital ceiling + fee reserve never breached", tools: ["riskEngine", "capital"], execution: "advisory-only" },
  D08: { kpi: "Protective exits on held inventory only", tools: ["managePositions"], execution: "shared-cycle" },
  D09: { kpi: "Honest journal / reject / sim fill logging", tools: ["alexis_trade_audit"], execution: "shared-cycle" },
  D10: { kpi: "Hera liaison reports; zero member orders", tools: ["heraReporter"], execution: "report-only" },
};

export function buildSpecialistKpis(): SpecialistKpi[] {
  return buildMyrmidonRoster().map((agent) => {
    const meta = DIVISION_KPI[agent.corpsDivisionId] || {
      kpi: "Division duty on shared cycle",
      tools: [agent.reuse],
      execution: "shared-cycle" as const,
    };
    return {
      id: agent.id,
      myrmidon: agent.myrmidonDivision,
      responsibility: agent.assignment,
      kpi: meta.kpi,
      tools: meta.tools,
      execution: meta.execution,
      maySubmitOrders: false,
      testable: true,
    };
  });
}

export type SpecialistInspection = SpecialistKpi & {
  runtime: MyrmidonAgentHealth;
  operational: "verified-working" | "idle-investigated" | "blocked-safety" | "unknown";
  remediation: string;
};

export function inspectAllSpecialists(): {
  at: string;
  counts: { verifiedWorking: number; idle: number; blockedSafety: number; unknown: number };
  specialists: SpecialistInspection[];
  divisions: typeof CORPS_DIVISIONS;
  architectureNote: string;
} {
  const health = buildMyrmidonHealthSnapshot();
  const byId = new Map(health.agents.map((a) => [a.id, a]));
  const kpis = buildSpecialistKpis();
  const specialists: SpecialistInspection[] = kpis.map((kpi) => {
    const runtime = byId.get(kpi.id) || {
      id: kpi.id,
      division: "",
      myrmidon: kpi.myrmidon,
      state: "unknown" as const,
      assignment: kpi.responsibility,
      lastMetric: "",
      maySubmitOrders: false as const,
      measurable: true as const,
    };
    let operational: SpecialistInspection["operational"] = "unknown";
    let remediation = "Await runtime agents.json metrics.";
    if (runtime.state === "working") {
      operational = "verified-working";
      remediation = "On shared cycle — keep measurable via lastMetric.";
    } else if (runtime.state === "idle") {
      operational = "idle-investigated";
      remediation =
        runtime.id === "D03-W01"
          ? "Oracle qualify gate idle (qualified=0). Feed published wallet stats into elite/qualify or run paper qualify simulation — do not invent PnL."
          : "Idle — ensure upstream division outputs are present.";
    } else if (runtime.state === "blocked") {
      operational = "blocked-safety";
      remediation =
        "Aegis capital protection active. Test with simulated balances above fee reserve; preserve 50% hard ceiling. Do not deposit real funds.";
    }
    return { ...kpi, runtime, operational, remediation };
  });

  return {
    at: new Date().toISOString(),
    counts: {
      verifiedWorking: specialists.filter((s) => s.operational === "verified-working").length,
      idle: specialists.filter((s) => s.operational === "idle-investigated").length,
      blockedSafety: specialists.filter((s) => s.operational === "blocked-safety").length,
      unknown: specialists.filter((s) => s.operational === "unknown").length,
    },
    specialists,
    divisions: CORPS_DIVISIONS,
    architectureNote:
      "100 tracked specialist roles on one Alexis cycle — not 100 separate model processes. maySubmitOrders=false for all specialists.",
  };
}
