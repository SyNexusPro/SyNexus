/**
 * Hera research specialists — tool-connected, not clip-only.
 * Market / Security / History retrieve real notes when possible.
 * None can trade, unpause, sign, or invent fills. Missing data is labeled UNAVAILABLE.
 */
import { RunnableLambda, RunnableSequence } from "@langchain/core/runnables";
import { assessSwap } from "../market/buyGate.js";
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

async function fetchDexScreener(mint: string, fetchImpl: typeof fetch): Promise<string | null> {
  try {
    const response = await fetchImpl(`https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(mint)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const body = (await response.json()) as {
      pairs?: Array<{
        chainId?: string;
        dexId?: string;
        priceUsd?: string;
        liquidity?: { usd?: number };
        volume?: { h24?: number };
        priceChange?: { h24?: number };
        baseToken?: { symbol?: string; name?: string };
      }>;
    };
    const pairs = Array.isArray(body.pairs) ? body.pairs.filter((p) => (p.chainId || "").toLowerCase() === "solana") : [];
    const top = pairs[0];
    if (!top) return null;
    const symbol = top.baseToken?.symbol || "unknown";
    const name = top.baseToken?.name || symbol;
    const price = top.priceUsd || "unavailable";
    const liq = top.liquidity?.usd != null ? `$${Math.round(top.liquidity.usd)}` : "unavailable";
    const vol = top.volume?.h24 != null ? `$${Math.round(top.volume.h24)}` : "unavailable";
    const chg = top.priceChange?.h24 != null ? `${top.priceChange.h24}%` : "unavailable";
    return [
      `[LIVE] Market specialist DexScreener note for ${name} (${symbol}) on ${top.dexId || "dex"}.`,
      `mint=${mint}`,
      `priceUsd=${price}`,
      `liquidityUsd=${liq}`,
      `volume24hUsd=${vol}`,
      `change24h=${chg}`,
      "Prices move. This note is a snapshot, not advice.",
    ].join(" ");
  } catch {
    return null;
  }
}

async function fetchMarketNote(
  packet: ResearchPacket,
  fetchImpl: typeof fetch,
): Promise<{ note: string; freshness: ResearchFreshness }> {
  const supplied = clip(packet.market);
  if (supplied) return { note: `[SUPPLIED] ${supplied}`, freshness: "SUPPLIED" };
  const mint = packet.mint || extractMint(packet.question, "");
  if (!mint) {
    return {
      note: "Market specialist: UNAVAILABLE — no mint or live market note was supplied. Do not invent prices.",
      freshness: "UNAVAILABLE",
    };
  }
  const live = await fetchDexScreener(mint, fetchImpl);
  if (live) return { note: clip(live), freshness: "LIVE" };
  return {
    note: `Market specialist: UNAVAILABLE — DexScreener did not return Solana pairs for ${mint}. Do not invent prices.`,
    freshness: "UNAVAILABLE",
  };
}

async function fetchSecurityNote(
  packet: ResearchPacket,
  fetchImpl: typeof fetch,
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
      return { note: clip(note), freshness: "LIVE" };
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
    const { note, freshness } = await fetchMarketNote(packet, fetchImpl);
    return { ...packet, market: note, marketFreshness: freshness };
  });

  const securityAgent = RunnableLambda.from(async (packet: ResearchPacket): Promise<ResearchPacket> => {
    const { note, freshness } = await fetchSecurityNote(packet, fetchImpl);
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
