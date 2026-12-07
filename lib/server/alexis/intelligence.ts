/**
 * Alexis trading intelligence — paper/simulation only.
 * Uses genuine market/security retrieval; never signs or broadcasts.
 */
import { assessSwap } from "../market/buyGate.js";
import { coordinateResearchDetailed } from "../hera/researchAgents.js";
import { parseSolanaMint } from "../hera/solanaMint.js";
import { liveLockdownSnapshot } from "./liveLockdown.js";
import { buildMyrmidonHealthSnapshot } from "./myrmidon/health.js";
import { HARD_MAX_EXPOSURE_PCT, type CustomerTradingRules } from "./riskEngine.js";

export type AlexisBriefing = {
  at: string;
  commander: "Alexis";
  parent: "Synexus Titan AI";
  lead: "Hera";
  simulationOnly: true;
  lockdown: ReturnType<typeof liveLockdownSnapshot>;
  market: string;
  security: string;
  history: string;
  researchFreshness: {
    market: string;
    security: string;
    history: string;
    latencyMs: number;
  };
  legion: {
    working: number;
    idle: number;
    blocked: number;
    tracked: number;
    notes: string[];
  };
  riskSummary: string;
  heraLiaison: string;
  customerGuidance: string[];
  performanceDisclaimer: string;
};

export async function buildAlexisBriefing(input: {
  question?: string;
  mint?: string | null;
  rules?: CustomerTradingRules | null;
  simulatedWalletSol?: number;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<AlexisBriefing> {
  const env = input.env || process.env;
  const lockdown = liveLockdownSnapshot(env);
  const mint =
    (input.mint && parseSolanaMint(input.mint)) ||
    parseSolanaMint(String(input.question || "").match(/[1-9A-HJ-NP-Za-km-z]{32,44}/)?.[0] || "") ||
    null;
  const question =
    input.question?.trim() ||
    (mint ? `Alexis paper briefing for mint ${mint}` : "Alexis paper market briefing (no mint supplied)");

  const research = await coordinateResearchDetailed(
    {
      question,
      market: "",
      security: "",
      history: "Alexis paper desk: preserve prior lessons; never invent fills.",
    },
    { fetchImpl: input.fetchImpl, env },
  );

  // Optional extra security confirmation when mint present
  let securityExtra = research.brief;
  if (mint) {
    try {
      const screen = await assessSwap(mint, input.fetchImpl || fetch);
      securityExtra = `SyNScan allowedBuy=${screen.allowed} reasons=${screen.reasons.join(",") || "none"}. ${screen.note}`;
    } catch {
      /* research brief already carries freshness */
    }
  }

  const health = buildMyrmidonHealthSnapshot();
  const wallet = input.simulatedWalletSol ?? 0;
  const rules = input.rules;
  const riskSummary = rules
    ? [
        `Simulated wallet ${wallet.toFixed(4)} SOL.`,
        `Customer max allocation ${rules.maxCapitalAllocationPct}% (hard ceiling ${HARD_MAX_EXPOSURE_PCT}%).`,
        `Per-trade max ${rules.maxInvestmentPerTradeSol} SOL · slippage ≤ ${rules.maxSlippageBps} bps.`,
        `Emergency stop ${rules.emergencyStop ? "ON" : "off"} · approval required ${rules.requireManualApproval ? "yes" : "no"}.`,
        "Alexis will not raise customer risk limits.",
      ].join(" ")
    : `Hard capital ceiling ${HARD_MAX_EXPOSURE_PCT}%. Configure rules in Alexis setup (paper).`;

  return {
    at: new Date().toISOString(),
    commander: "Alexis",
    parent: "Synexus Titan AI",
    lead: "Hera",
    simulationOnly: true,
    lockdown,
    market: research.brief,
    security: securityExtra,
    history: "Paper desk retains customer-isolated audit rows when Supabase is connected.",
    researchFreshness: {
      market: research.marketFreshness,
      security: research.securityFreshness,
      history: research.historyFreshness,
      latencyMs: research.latencyMs,
    },
    legion: {
      working: health.totals.working,
      idle: health.totals.idle,
      blocked: health.totals.blocked,
      tracked: health.totals.tracked,
      notes: health.notes,
    },
    riskSummary,
    heraLiaison:
      "Hermes/Command reports to Hera for intel approve/veto only. Hera never places member orders; Alexis commands the Myrmidon Legion under Titan AI.",
    customerGuidance: [
      "You are in simulation / paper mode — no real funds move.",
      "Pantheon ($20/mo) includes Alexis; there is no separate bot fee.",
      "Connect only officially permitted platform auth; Alexis will not bypass authorization.",
      "Live trading stays locked for Olympus until you explicitly authorize a future phase.",
    ],
    performanceDisclaimer: "Past or simulated results do not guarantee future profits or win rates.",
  };
}
