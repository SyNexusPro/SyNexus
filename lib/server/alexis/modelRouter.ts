/**
 * Secure model routing for Alexis / Myrmidon (Phase 4).
 * Never routes to live execution tools. Customer context stays isolated.
 * Conversational assist tracks Hera tip-of-line chat pins via modelDefaults.
 */
import { alexisAssistModel } from "../hera/modelDefaults.js";
import { liveExecutionPermitted, liveLockdownSnapshot } from "./liveLockdown.js";

export type ModelRoutePurpose =
  | "briefing"
  | "research"
  | "risk_explain"
  | "customer_assist"
  | "hera_liaison"
  | "learning_summary";

export type ModelRouteDecision = {
  purpose: ModelRoutePurpose;
  provider: "hera-research" | "local-rules" | "openai-compatible" | "none";
  modelHint: string;
  allowTools: string[];
  denyTools: string[];
  simulationOnly: true;
  mayExecuteLive: false;
  note: string;
};

const DENY_ALWAYS = [
  "sign_transaction",
  "broadcast_transaction",
  "live_swap",
  "copy_trade_live",
  "withdraw",
  "transfer_funds",
] as const;

export function routeAlexisModel(
  purpose: ModelRoutePurpose,
  env: Record<string, string | undefined> = process.env,
): ModelRouteDecision {
  const lockdown = liveLockdownSnapshot(env);
  void liveExecutionPermitted(env); // assert path stays cold

  const baseDeny = [...DENY_ALWAYS];
  switch (purpose) {
    case "briefing":
    case "research":
      return {
        purpose,
        provider: "hera-research",
        modelHint: "synexus-research-desk",
        allowTools: ["dexscreener", "dexscreener_market", "goplus", "buyGate", "myrmidon_health", "synScan"],
        denyTools: baseDeny,
        simulationOnly: true,
        mayExecuteLive: false,
        note: lockdown.note,
      };
    case "risk_explain":
      return {
        purpose,
        provider: "local-rules",
        modelHint: "riskEngine-deterministic",
        allowTools: ["riskEngine", "capitalSim"],
        denyTools: baseDeny,
        simulationOnly: true,
        mayExecuteLive: false,
        note: "Deterministic risk explanation — no LLM override of customer ceilings.",
      };
    case "customer_assist":
    case "hera_liaison":
      return {
        purpose,
        provider: String(env.OPENAI_API_KEY || "").trim() ? "openai-compatible" : "hera-research",
        modelHint: alexisAssistModel(env),
        allowTools: ["briefing", "sandbox_catalog", "specialist_inspect"],
        denyTools: baseDeny,
        simulationOnly: true,
        mayExecuteLive: false,
        note: "Conversational assist only (Hera tip-of-line chat pin). Live trade tools denied.",
      };
    case "learning_summary":
      return {
        purpose,
        provider: "local-rules",
        modelHint: "paper-lesson-compressor",
        allowTools: ["agent_memory", "audit_log"],
        denyTools: baseDeny,
        simulationOnly: true,
        mayExecuteLive: false,
        note: "Controlled learning summaries from paper audits only.",
      };
    default:
      return {
        purpose,
        provider: "none",
        modelHint: "blocked",
        allowTools: [],
        denyTools: baseDeny,
        simulationOnly: true,
        mayExecuteLive: false,
        note: "Unknown purpose — refuse tool access.",
      };
  }
}
