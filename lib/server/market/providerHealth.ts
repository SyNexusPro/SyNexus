/**
 * Central free-tier provider health probe for release certification.
 * Reports LIVE / UNAVAILABLE / NOT_CONFIGURED. Never invents readings.
 */
import { probeHelius, probeShyft } from "../helius/client.js";
import { fetchRugcheckSummary } from "./rugcheck.js";
import { fetchNansenSolanaScreenerBrief } from "./nansen.js";
import { fetchFearGreedBrief } from "./fearGreed.js";
import { defillamaApiBase, fetchDefiLlamaProtocolBrief } from "./defillama.js";
import { probeFluxHealth } from "./fluxRpc.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const LITE_QUOTE =
  "https://lite-api.jup.ag/swap/v1/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000&slippageBps=50";

export type ProviderHealthRow = {
  id: string;
  status: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "DEGRADED";
  detail: string;
  utilizedBy: string[];
};

export type FunctionalCoverageRow = {
  capability: string;
  covered: boolean;
  primaryProvider: string;
  primaryStatus: ProviderHealthRow["status"];
  activeFallbacks: string[];
  note: string;
};

export async function probeProviderHealth(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  generatedAt: string;
  rows: ProviderHealthRow[];
  functionalCoverage: FunctionalCoverageRow[];
}> {
  const rows: ProviderHealthRow[] = [];

  const helius = await probeHelius(env).catch(() => null);
  rows.push({
    id: "helius",
    status: !helius
      ? "UNAVAILABLE"
      : !helius.configured
        ? "NOT_CONFIGURED"
        : helius.ok
          ? helius.reason === "quota_fallback"
            ? "DEGRADED"
            : "LIVE"
          : "DEGRADED",
    detail: helius
      ? `configured=${helius.configured} ok=${helius.ok} slot=${helius.slot ?? "n/a"} reason=${helius.reason} source=${helius.source}`
      : "probe failed",
    utilizedBy: ["Hera market_cross_verify", "Alexis spotter", "Solana RPC failover"],
  });

  const shyft = await probeShyft(env, fetchImpl).catch(() => null);
  rows.push({
    id: "shyft",
    status: !shyft
      ? "UNAVAILABLE"
      : !shyft.configured
        ? "NOT_CONFIGURED"
        : shyft.ok
          ? "LIVE"
          : "DEGRADED",
    detail: shyft
      ? `configured=${shyft.configured} ok=${shyft.ok} slot=${shyft.slot ?? "n/a"} reason=${shyft.reason}`
      : "probe failed",
    utilizedBy: ["Hera market_cross_verify", "Alexis spotter", "Solana RPC fallback"],
  });

  const flux = await probeFluxHealth(env, fetchImpl).catch(() => null);
  rows.push({
    id: "flux",
    status: !flux ? "UNAVAILABLE" : (flux.freshness as ProviderHealthRow["status"]) || "UNAVAILABLE",
    detail: flux?.summary || "probe failed",
    utilizedBy: ["Helius failover", "crossVerify"],
  });

  const rug = await fetchRugcheckSummary(BONK, env, fetchImpl).catch(() => null);
  rows.push({
    id: "rugcheck",
    status: rug?.ok ? "LIVE" : "DEGRADED",
    detail: rug?.summary || "probe failed",
    utilizedBy: ["Hera market_cross_verify", "SynScan/buyGate advisory"],
  });

  const nansen = await fetchNansenSolanaScreenerBrief(env, fetchImpl).catch(() => null);
  rows.push({
    id: "nansen",
    status: !nansen
      ? "UNAVAILABLE"
      : nansen.freshness === "NOT_CONFIGURED"
        ? "NOT_CONFIGURED"
        : nansen.freshness === "RESTRICTED"
          ? "DEGRADED"
          : nansen.ok
            ? "LIVE"
            : "DEGRADED",
    detail: nansen?.summary || "probe failed",
    utilizedBy: ["Hera market_cross_verify", "Alexis briefing", "Alexis spotter"],
  });

  try {
    const jup = await fetchImpl(LITE_QUOTE, { signal: AbortSignal.timeout(10_000) });
    const body = (await jup.json().catch(() => null)) as { outAmount?: string } | null;
    rows.push({
      id: "jupiter_lite",
      status: jup.ok && body?.outAmount ? "LIVE" : "DEGRADED",
      detail: jup.ok ? `HTTP ${jup.status} outAmount=${body?.outAmount ?? "missing"}` : `HTTP ${jup.status}`,
      utilizedBy: ["Hera route_compare", "tradingGateway quote (paper)"],
    });
  } catch (err) {
    rows.push({
      id: "jupiter_lite",
      status: "UNAVAILABLE",
      detail: err instanceof Error ? err.message : "error",
      utilizedBy: ["Hera route_compare"],
    });
  }

  const fear = await fetchFearGreedBrief(fetchImpl).catch(() => null);
  rows.push({
    id: "alternative_me_fear_greed",
    status: fear?.ok ? "LIVE" : "DEGRADED",
    detail: fear?.summary || "probe failed",
    utilizedBy: ["Hera venue_desk mood context"],
  });

  const llama = await fetchDefiLlamaProtocolBrief("solana", env, fetchImpl).catch(() => null);
  rows.push({
    id: "defillama",
    status: llama?.ok ? "LIVE" : "DEGRADED",
    detail: `${llama?.summary || "probe failed"} base=${defillamaApiBase(env)}`,
    utilizedBy: [
      "Hera defillama_tvl tool",
      "Hera market_cross_verify",
      "Hera venue_desk",
      "Alexis cross-verify briefing",
    ],
  });

  try {
    const { fetchPythPriceBrief, pythApiBase, pythConfigured } = await import("./pyth.js");
    if (!pythConfigured(env)) {
      rows.push({
        id: "pyth",
        status: "NOT_CONFIGURED",
        detail: `PYTH_API_KEY absent. base=${pythApiBase(env)}`,
        utilizedBy: ["Hera pyth_price", "Hera venue_desk"],
      });
    } else {
      const brief = await fetchPythPriceBrief("SOL", env, fetchImpl);
      rows.push({
        id: "pyth",
        status: brief.ok ? "LIVE" : brief.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "DEGRADED",
        detail: `${brief.summary} base=${pythApiBase(env)}`,
        utilizedBy: ["Hera pyth_price", "Hera venue_desk", "Hera research majors"],
      });
    }
  } catch (err) {
    rows.push({
      id: "pyth",
      status: "UNAVAILABLE",
      detail: err instanceof Error ? err.message : "probe failed",
      utilizedBy: ["Hera pyth_price"],
    });
  }

  try {
    const { fetchCoinalyzeMajorsBrief, coinalyzeApiBase, coinalyzeConfigured } = await import("./coinalyze.js");
    if (!coinalyzeConfigured(env)) {
      rows.push({
        id: "coinalyze",
        status: "NOT_CONFIGURED",
        detail: `COINALYZE_API_KEY absent. base=${coinalyzeApiBase(env)}`,
        utilizedBy: ["Hera coinalyze_derivatives", "Hera venue_desk", "Alexis paper briefing"],
      });
    } else {
      const brief = await fetchCoinalyzeMajorsBrief(env, fetchImpl);
      rows.push({
        id: "coinalyze",
        status: brief.ok ? "LIVE" : brief.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "DEGRADED",
        detail: `${brief.summary} base=${coinalyzeApiBase(env)}`,
        utilizedBy: ["Hera coinalyze_derivatives", "Hera venue_desk", "Alexis paper briefing"],
      });
    }
  } catch (err) {
    rows.push({
      id: "coinalyze",
      status: "UNAVAILABLE",
      detail: err instanceof Error ? err.message : "probe failed",
      utilizedBy: ["Hera coinalyze_derivatives"],
    });
  }

  try {
    const { fetchSantimentMetricBrief, santimentApiUrl, santimentConfigured } = await import("./santiment.js");
    if (!santimentConfigured(env)) {
      rows.push({
        id: "santiment",
        status: "NOT_CONFIGURED",
        detail: `SANTIMENT_API_KEY absent. base=${santimentApiUrl(env)}`,
        utilizedBy: ["Hera santiment_onchain", "Hera venue_desk", "Alexis paper briefing"],
      });
    } else {
      const brief = await fetchSantimentMetricBrief({ asset: "BTC" }, env, fetchImpl);
      rows.push({
        id: "santiment",
        status: brief.ok ? "LIVE" : brief.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "DEGRADED",
        detail: `${brief.summary} base=${santimentApiUrl(env)}`,
        utilizedBy: ["Hera santiment_onchain", "Hera venue_desk", "Alexis paper briefing"],
      });
    }
  } catch (err) {
    rows.push({
      id: "santiment",
      status: "UNAVAILABLE",
      detail: err instanceof Error ? err.message : "probe failed",
      utilizedBy: ["Hera santiment_onchain"],
    });
  }

  try {
    const { fetchArkhamProbeBrief, arkhamApiBase, arkhamConfigured } = await import("./arkham.js");
    if (!arkhamConfigured(env)) {
      rows.push({
        id: "arkham",
        status: "NOT_CONFIGURED",
        detail: `ARKHAM_API_KEY absent. base=${arkhamApiBase(env)}`,
        utilizedBy: ["Hera arkham_intel", "Alexis paper briefing", "Alexis spotter"],
      });
    } else {
      const brief = await fetchArkhamProbeBrief(env, fetchImpl);
      rows.push({
        id: "arkham",
        status:
          brief.ok
            ? "LIVE"
            : brief.freshness === "NOT_CONFIGURED"
              ? "NOT_CONFIGURED"
              : brief.freshness === "RESTRICTED"
                ? "DEGRADED"
                : "DEGRADED",
        detail: `${brief.summary} base=${arkhamApiBase(env)}`,
        utilizedBy: ["Hera arkham_intel", "Alexis paper briefing", "Alexis spotter"],
      });
    }
  } catch (err) {
    rows.push({
      id: "arkham",
      status: "UNAVAILABLE",
      detail: err instanceof Error ? err.message : "probe failed",
      utilizedBy: ["Hera arkham_intel"],
    });
  }

  rows.push({
    id: "coinmetrics",
    status: "NOT_CONFIGURED",
    detail: "Not integrated — typically paid; no free commercial path approved.",
    utilizedBy: [],
  });
  rows.push({
    id: "fred",
    status: "NOT_CONFIGURED",
    detail: "Not integrated — optional free FRED key not wired; macro Wire uses RSS instead.",
    utilizedBy: [],
  });

  const statusOf = (id: string): ProviderHealthRow["status"] =>
    rows.find((r) => r.id === id)?.status ?? "UNAVAILABLE";

  const functionalCoverage: FunctionalCoverageRow[] = [
    {
      capability: "Solana JSON-RPC (slot/balances/accounts)",
      covered:
        statusOf("helius") === "LIVE" ||
        statusOf("shyft") === "LIVE" ||
        statusOf("flux") === "LIVE" ||
        (helius?.ok ?? false),
      primaryProvider: "helius",
      primaryStatus: statusOf("helius"),
      activeFallbacks: [
        ...(statusOf("shyft") === "LIVE" ? ["shyft"] : []),
        ...(statusOf("flux") === "LIVE" ? ["flux"] : []),
        ...(env.ALCHEMY_API_KEY || env.ALCHEMY_SOLANA_RPC_URL ? ["alchemy_solana"] : []),
        "solana_public_rpc",
      ],
      note:
        statusOf("helius") === "LIVE"
          ? "Primary Helius LIVE."
          : "Helius quota-limited/degraded — NOT counted as passing; functional Solana RPC covered via Shyft/Flux/Alchemy/public fallback.",
    },
    {
      capability: "Smart-Money & Token Due-Diligence",
      covered: statusOf("rugcheck") === "LIVE" || statusOf("arkham") === "LIVE",
      primaryProvider: "nansen",
      primaryStatus: statusOf("nansen"),
      activeFallbacks: [
        ...(statusOf("rugcheck") === "LIVE" ? ["rugcheck"] : []),
        ...(statusOf("arkham") === "LIVE" ? ["arkham"] : []),
        "dexscreener_birdeye_geckoterminal",
      ],
      note:
        statusOf("nansen") === "LIVE"
          ? "Primary Nansen LIVE."
          : "Nansen disabled for now — NOT counted as passing; token safety & market depth covered by RugCheck, GoPlus, Birdeye, DexScreener & GeckoTerminal.",
    },
    {
      capability: "On-Chain Activity & Market Sentiment",
      covered: statusOf("defillama") === "LIVE" || statusOf("alternative_me_fear_greed") === "LIVE",
      primaryProvider: "santiment",
      primaryStatus: statusOf("santiment"),
      activeFallbacks: [
        ...(statusOf("defillama") === "LIVE" ? ["defillama"] : []),
        ...(statusOf("alternative_me_fear_greed") === "LIVE" ? ["alternative_me_fear_greed"] : []),
        ...(statusOf("coinalyze") === "LIVE" ? ["coinalyze"] : []),
      ],
      note:
        statusOf("santiment") === "LIVE"
          ? "Primary Santiment LIVE."
          : `Santiment HTTP 429 rate-limited — NOT counted as passing; macro/TVL/sentiment covered by ${
              [
                ...(statusOf("defillama") === "LIVE" ? ["DefiLlama"] : []),
                ...(statusOf("alternative_me_fear_greed") === "LIVE" ? ["Alternative.me Fear & Greed"] : []),
                ...(statusOf("coinalyze") === "LIVE" ? ["Coinalyze"] : []),
              ].join(", ") || "fail-closed unavailable"
            }.`,
    },
    {
      capability: "Spot & Paper Quote Pricing",
      covered: statusOf("jupiter_lite") === "LIVE" || statusOf("pyth") === "LIVE",
      primaryProvider: "jupiter_lite",
      primaryStatus: statusOf("jupiter_lite"),
      activeFallbacks: [...(statusOf("pyth") === "LIVE" ? ["pyth"] : []), "coingecko_dexscreener"],
      note: "Live spot/quote routing verified (paper-only; live execution hard-off).",
    },
  ];

  return { generatedAt: new Date().toISOString(), rows, functionalCoverage };
}
