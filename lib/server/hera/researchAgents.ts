/**
 * Hera research specialists — tool-connected, not clip-only.
 * Market / Security / History retrieve real notes when possible.
 * None can trade, unpause, sign, or invent fills. Missing data is labeled UNAVAILABLE.
 */
import { RunnableLambda, RunnableSequence } from "@langchain/core/runnables";
import { assessSwap } from "../market/buyGate.js";
import { buildAlchemyWalletBrief } from "../alchemy/intelligence.js";
import { isEvmAddress } from "../alchemy/client.js";
import { buildDexMarketBrief } from "../market/dexscreener.js";
import { fetchRaydiumMarket } from "../market/raydiumMarket.js";
import { fetchRugcheckSummary } from "../market/rugcheck.js";
import { parseSolanaMint } from "./solanaMint.js";
import { traceHera } from "./aiTrace.js";
import { recordResearchEval } from "./researchEval.js";
import { recordMintScreen } from "./knowledgeGraph.js";
import { formatMemoryHits, recallMemory } from "./memory.js";

export type ResearchFreshness = "LIVE" | "CACHED" | "SUPPLIED" | "UNAVAILABLE" | "SIMULATED";

export type ResearchPacket = {
  question: string;
  market: string;
  security: string;
  history: string;
  brief: string;
  mint?: string | null;
  marketFreshness?: ResearchFreshness;
  securityFreshness?: ResearchFreshness;
  historyFreshness?: ResearchFreshness;
  startedAtMs?: number;
};

export type ResearchResult = {
  brief: string;
  mint: string | null;
  marketFreshness: ResearchFreshness;
  securityFreshness: ResearchFreshness;
  historyFreshness: ResearchFreshness;
  latencyMs: number;
};

function clip(value: string, max = 1200): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : "";
}

function extractMint(question: string, supplied: string): string | null {
  const fromQuestion = question.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || [];
  const fromSupplied = supplied.match(/[1-9A-HJ-NP-Za-km-z]{32,44}/g) || [];
  for (const candidate of [...fromQuestion, ...fromSupplied]) {
    const mint = parseSolanaMint(candidate);
    if (mint) return mint;
  }
  return null;
}

function extractEvmAddress(question: string, supplied: string): string | null {
  const match = `${question}\n${supplied}`.match(/0x[a-fA-F0-9]{40}/);
  return match && isEvmAddress(match[0]) ? match[0] : null;
}

async function fetchMarketNote(
  packet: ResearchPacket,
  fetchImpl: typeof fetch,
  env: Record<string, string | undefined>,
): Promise<{ note: string; freshness: ResearchFreshness }> {
  const supplied = clip(packet.market);
  if (supplied) return { note: `[SUPPLIED] ${supplied}`, freshness: "SUPPLIED" };
  const mint = packet.mint || extractMint(packet.question, "");
  if (mint) {
    const brief = await buildDexMarketBrief({
      address: mint,
      chainId: "solana",
      question: packet.question,
      env,
      fetchImpl,
    });
    const raydium = await fetchRaydiumMarket(mint, env, fetchImpl);
    if (brief.ok) {
      return {
        note: clip(`Market specialist ${brief.summary} ${raydium.summary}`),
        freshness: brief.freshness === "CACHED" ? "CACHED" : "LIVE",
      };
    }
    if (raydium.ok) {
      return {
        note: clip(`Market specialist ${raydium.summary}`),
        freshness: raydium.freshness === "CACHED" ? "CACHED" : "LIVE",
      };
    }
    return {
      note: `Market specialist: UNAVAILABLE — DexScreener did not return Solana pairs for ${mint}. ${raydium.summary} Do not invent prices.`,
      freshness: "UNAVAILABLE",
    };
  }
  const evm = extractEvmAddress(packet.question, "");
  if (evm) {
    const brief = await buildAlchemyWalletBrief({
      address: evm,
      question: packet.question,
      env,
      fetchImpl,
    });
    return {
      note: clip(brief.summary),
      freshness: brief.freshness === "CACHED" ? "CACHED" : brief.ok ? "LIVE" : "UNAVAILABLE",
    };
  }
  return {
    note: "Market specialist: UNAVAILABLE — no mint or live market note was supplied. Do not invent prices.",
    freshness: "UNAVAILABLE",
  };
}

async function fetchSecurityNote(
  packet: ResearchPacket,
  fetchImpl: typeof fetch,
  env: Record<string, string | undefined>,
): Promise<{ note: string; freshness: ResearchFreshness }> {
  const supplied = clip(packet.security);
  // Prefer live GoPlus when a mint is present, even if a generic supplied hint exists.
  const mint = packet.mint || extractMint(packet.question, packet.market);
  if (mint) {
    try {
      const screen = await assessSwap(mint, fetchImpl);
      const note = [
        `[LIVE] Security specialist GoPlus/SyNScan note.`,
        `mint=${mint}`,
        `allowedBuy=${screen.allowed}`,
        `listed=${screen.listed}`,
        `reasons=${screen.reasons.join(",") || "none"}`,
        `priceUsd=${screen.priceUsd ?? "unavailable"}`,
        screen.note,
        "A passing screen is not a guarantee the token is safe.",
      ].join(" ");
      const rug = await fetchRugcheckSummary(mint, env, fetchImpl);
      return { note: clip(`${note} ${rug.summary}`), freshness: "LIVE" };
    } catch {
      /* fall through */
    }
  }
  if (supplied) return { note: `[SUPPLIED] ${supplied}`, freshness: "SUPPLIED" };
  return {
    note: "Security specialist: UNAVAILABLE — the requested checks were not run. Do not call the token safe.",
    freshness: "UNAVAILABLE",
  };
}

async function fetchHistoryNote(
  packet: ResearchPacket,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ note: string; freshness: ResearchFreshness }> {
  const supplied = clip(packet.history);
  if (supplied) return { note: `[SUPPLIED] ${supplied}`, freshness: "SUPPLIED" };

  const evm = extractEvmAddress(packet.question, packet.market);
  if (evm) {
    const brief = await buildAlchemyWalletBrief({
      address: evm,
      question: packet.question,
      env,
      fetchImpl,
    });
    if (brief.ok) {
      return {
        note: clip(`History specialist Alchemy transfers/NFT sample. ${brief.summary}`),
        freshness: brief.freshness === "CACHED" ? "CACHED" : "LIVE",
      };
    }
  }

  const query = clip(packet.question, 400) || packet.mint || "";
  if (!query || query.length < 8) {
    return {
      note: "History specialist: UNAVAILABLE — no question or mint to search. Do not invent past results.",
      freshness: "UNAVAILABLE",
    };
  }

  try {
    const hits = await recallMemory(env, query, fetchImpl);
    if (hits === "unavailable") {
      return {
        note: "History specialist: UNAVAILABLE — memory store was not readable. Do not invent past results.",
        freshness: "UNAVAILABLE",
      };
    }
    if (!hits.length) {
      return {
        note: "History specialist: empty — no stored research or trade pattern matched. Do not invent one.",
        freshness: "UNAVAILABLE",
      };
    }
    return { note: formatMemoryHits(hits), freshness: "CACHED" };
  } catch {
    return {
      note: "History specialist: UNAVAILABLE — memory lookup failed. Do not invent past results.",
      freshness: "UNAVAILABLE",
    };
  }
}

function buildSpecialistRunners(fetchImpl: typeof fetch, env: Record<string, string | undefined>) {
  const marketAgent = RunnableLambda.from(async (packet: ResearchPacket): Promise<ResearchPacket> => {
    const { note, freshness } = await fetchMarketNote(packet, fetchImpl, env);
    return { ...packet, market: note, marketFreshness: freshness };
  });

  const securityAgent = RunnableLambda.from(async (packet: ResearchPacket): Promise<ResearchPacket> => {
    const { note, freshness } = await fetchSecurityNote(packet, fetchImpl, env);
    return { ...packet, security: note, securityFreshness: freshness };
  });

  const historyAgent = RunnableLambda.from(async (packet: ResearchPacket): Promise<ResearchPacket> => {
    const { note, freshness } = await fetchHistoryNote(packet, env, fetchImpl);
    return { ...packet, history: note, historyFreshness: freshness };
  });

  const coordinator = RunnableLambda.from(async (packet: ResearchPacket): Promise<ResearchPacket> => ({
    ...packet,
    brief: [
      "RESEARCH COORDINATOR:",
      `Question: ${clip(packet.question, 300)}`,
      `Mint: ${packet.mint || "none"}`,
      `Market (${packet.marketFreshness || "UNAVAILABLE"}): ${packet.market}`,
      `Security (${packet.securityFreshness || "UNAVAILABLE"}): ${packet.security}`,
      `History (${packet.historyFreshness || "UNAVAILABLE"}): ${packet.history}`,
      "The specialists cannot trade, unpause the bot, or sign a wallet. UNAVAILABLE means unchecked — never invent a finding.",
    ].join("\n"),
  }));

  return RunnableSequence.from([marketAgent, securityAgent, historyAgent, coordinator]);
}

export async function coordinateResearchDetailed(
  input: Omit<ResearchPacket, "brief">,
  options: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> } = {},
): Promise<ResearchResult> {
  const started = Date.now();
  const fetchImpl = options.fetchImpl || fetch;
  const env = options.env || process.env;
  const mint = input.mint ?? extractMint(input.question, `${input.market}\n${input.security}`);
  const chain = buildSpecialistRunners(fetchImpl, env);
  const result = await chain.invoke({
    ...input,
    mint,
    brief: "",
    startedAtMs: started,
  });
  const latencyMs = Date.now() - started;
  const out: ResearchResult = {
    brief: result.brief,
    mint,
    marketFreshness: result.marketFreshness || "UNAVAILABLE",
    securityFreshness: result.securityFreshness || "UNAVAILABLE",
    historyFreshness: result.historyFreshness || "UNAVAILABLE",
    latencyMs,
  };
  if (mint && out.securityFreshness === "LIVE") {
    recordMintScreen(mint, "aegis", ["research_screen"]);
  }
  recordResearchEval({
    latencyMs,
    marketFreshness: out.marketFreshness,
    securityFreshness: out.securityFreshness,
    historyFreshness: out.historyFreshness,
    grounded:
      out.marketFreshness !== "UNAVAILABLE" ||
      out.securityFreshness !== "UNAVAILABLE" ||
      out.historyFreshness === "SUPPLIED" ||
      out.historyFreshness === "CACHED",
  });
  void traceHera(env, {
    name: "hera.research_specialists",
    decision: "coordinate",
    why: "tool-connected market/security/history specialists",
    input: { question: input.question.slice(0, 200), mint },
    output: {
      marketFreshness: out.marketFreshness,
      securityFreshness: out.securityFreshness,
      historyFreshness: out.historyFreshness,
      latencyMs,
    },
  });
  return out;
}

/** Back-compat: returns coordinator brief string for Titan chat. */
export async function coordinateResearch(input: Omit<ResearchPacket, "brief">): Promise<string> {
  const result = await coordinateResearchDetailed(input);
  return result.brief;
}
