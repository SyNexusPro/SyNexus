/**
 * Alexis trading intelligence — paper/simulation only.
 * Uses genuine market/security retrieval; never signs or broadcasts.
 */
import { buildAlchemyWalletBrief } from "../alchemy/intelligence.js";
import { isEvmAddress } from "../alchemy/client.js";
import { coordinateResearchDetailed } from "../hera/researchAgents.js";
import { parseSolanaMint } from "../hera/solanaMint.js";
import { crossVerifyTokenMarket } from "../market/crossVerify.js";
import { liveLockdownSnapshot } from "./liveLockdown.js";
import { buildMyrmidonHealthSnapshot } from "./myrmidon/health.js";
import { HARD_MAX_EXPOSURE_PCT, type CustomerTradingRules } from "./riskEngine.js";
import { heraAlexisOversightText } from "./division/oversight.js";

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

  // Optional extra security + DexScreener/Helius/Birdeye cross-check when mint present
  let securityExtra = research.brief;
  let crossNote = "";
  if (mint) {
    securityExtra = research.brief;
    try {
      const cross = await crossVerifyTokenMarket({
        address: mint,
        chainId: "solana",
        env,
        fetchImpl: input.fetchImpl,
      });
      crossNote = cross.summary;
      if (cross.agreement === "conflict") {
        crossNote = `${crossNote} Conflicting market readings were not treated as confirmed prices.`;
      }
    } catch {
      crossNote = "Cross-provider verification UNAVAILABLE.";
    }
  }

  const evmMatch = String(input.question || "").match(/0x[a-fA-F0-9]{40}/);
  const evmAddress = evmMatch && isEvmAddress(evmMatch[0]) ? evmMatch[0] : null;
  let alchemyNote = "";
  if (evmAddress) {
    try {
      const brief = await buildAlchemyWalletBrief({
        address: evmAddress,
        question: input.question,
        env,
        fetchImpl: input.fetchImpl,
      });
      alchemyNote = brief.summary;
      if (!mint) {
        securityExtra = `${securityExtra}\nAlchemy/EVM: ${alchemyNote}`;
      }
    } catch {
      alchemyNote = "Alchemy EVM note unavailable.";
    }
  }

  let derivativesNote = "";
  let onchainNote = "";
  let arkhamNote = "";
  let newsRiskNote = "";
  try {
    const { buildAlexisNewsRiskBrief } = await import("../market/cryptoNewsFeed.js");
    const newsBrief = await buildAlexisNewsRiskBrief({ env, fetchImpl: input.fetchImpl });
    newsRiskNote = newsBrief.summary;
  } catch {
    newsRiskNote = "Wire/News risk feed: UNAVAILABLE. Do not invent breaking news.";
  }
  try {
    const { fetchCoinalyzeMajorsBrief, coinalyzeConfigured } = await import("../market/coinalyze.js");
    if (coinalyzeConfigured(env)) {
      derivativesNote = (await fetchCoinalyzeMajorsBrief(env, input.fetchImpl)).summary;
    }
  } catch {
    derivativesNote = "Coinalyze: UNAVAILABLE. Do not invent funding or open interest.";
  }
  try {
    const { fetchSantimentMajorsBrief, santimentConfigured } = await import("../market/santiment.js");
    if (santimentConfigured(env)) {
      onchainNote = await fetchSantimentMajorsBrief(env, input.fetchImpl);
    }
  } catch {
    onchainNote = "Santiment: UNAVAILABLE. Do not invent on-chain metrics.";
  }
  try {
    const { fetchArkhamAddressBrief, fetchArkhamSearchBrief, arkhamConfigured } = await import("../market/arkham.js");
    if (arkhamConfigured(env)) {
      if (evmAddress) {
        arkhamNote = (await fetchArkhamAddressBrief(evmAddress, env, input.fetchImpl, "ethereum")).summary;
      } else if (mint) {
        arkhamNote = (await fetchArkhamAddressBrief(mint, env, input.fetchImpl, "solana")).summary;
      } else {
        arkhamNote = (await fetchArkhamSearchBrief("binance", env, input.fetchImpl)).summary;
      }
    }
  } catch {
    arkhamNote = "Arkham: UNAVAILABLE. Do not invent entity labels.";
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
    market: [research.brief, crossNote, alchemyNote, derivativesNote, onchainNote, arkhamNote, newsRiskNote].filter(Boolean).join("\n"),
    security: securityExtra,
    history: alchemyNote
      ? `Paper desk retains customer-isolated audit rows when Supabase is connected. EVM history sample via Alchemy (read-only).`
      : "Paper desk retains customer-isolated audit rows when Supabase is connected.",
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
      `Hermes/Command reports to Hera for intel approve/veto only. A Hera honeypot/scam/critical veto is enforced by the deterministic security gate — Alexis cannot override it with a paper buy. Hera never places member orders; Alexis commands the Myrmidon Legion under Titan AI. Alexis market analysis for Hera: freshness market=${research.marketFreshness} security=${research.securityFreshness}; paper results stay customer-isolated and are not mixed into another user's research. ${heraAlexisOversightText(input.env ?? process.env)}`,
    customerGuidance: [
      "You are in simulation / paper mode — no real funds move.",
      "Pantheon ($20/mo) includes Alexis; there is no separate bot fee. Next Level ($10/mo) does not include Pantheon, social, or Alexis.",
      "SynScan security screening is required; missing or blocked screens fail closed.",
      "If Hera or SynScan flags a honeypot, scam, malicious contract, or critical warning — skip the trade.",
      "Connect only officially permitted platform auth; Alexis will not bypass authorization.",
      "Live trading stays locked for Olympus until you explicitly authorize a future phase.",
      "Simulated accuracy is not a guaranteed win rate or profit.",
    ],
    performanceDisclaimer: "Past or simulated results do not guarantee future profits or win rates.",
  };
}
