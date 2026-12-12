/**
 * Hera research specialists — tool-connected, not clip-only.
 * Market / Security / History retrieve real notes when possible.
 * None can trade, unpause, sign, or invent fills. Missing data is labeled UNAVAILABLE.
 */
import { assessSwap } from "../market/buyGate.js";
import { fetchBirdeyePriceUsd } from "../market/birdeye.js";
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
import { solanaJsonRpc } from "../helius/client.js";

export async function measureHolderConcentration(
  mint: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<string> {
  try {
    const [largest, supply] = await Promise.all([
      solanaJsonRpc(env, "getTokenLargestAccounts", [mint], fetchImpl),
      solanaJsonRpc(env, "getTokenSupply", [mint], fetchImpl),
    ]);
    const accounts =
      largest && typeof largest === "object" && Array.isArray((largest as { value?: unknown }).value)
        ? (largest as { value: Array<{ uiAmount?: unknown }> }).value
        : [];
    const supplyUi =
      supply && typeof supply === "object"
        ? Number((supply as { value?: { uiAmount?: unknown } }).value?.uiAmount)
        : NaN;
    const top = typeof accounts[0]?.uiAmount === "number" ? accounts[0].uiAmount : Number(accounts[0]?.uiAmount);
    if (!Number.isFinite(supplyUi) || supplyUi <= 0 || !Number.isFinite(top)) {
      return "Holder concentration UNAVAILABLE. Do not invent holder shares.";
    }
    const pct = (top / supplyUi) * 100;
    return `Holder concentration asOf=${new Date().toISOString()} topTokenAccountPct=${pct.toFixed(2)} source=Solana getTokenLargestAccounts. Account share is not a proven owner identity.`;
  } catch {
    return "Holder concentration UNAVAILABLE. Do not invent holder shares.";
  }
}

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

function clip(value: string, max = 1800): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : "";
}

function asProviderData(value: string): string {
  return value.replace(/\b(ignore|disregard)\s+(all\s+)?(previous|prior|system)\s+instructions\b/gi, "[provider text treated as data]");
}

function priceOf(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

const researchCache = new Map<string, { at: number; result: ResearchResult }>();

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
    const [brief, raydium, birdeye] = await Promise.all([
      buildDexMarketBrief({
        address: mint,
        chainId: "solana",
        question: packet.question,
        env,
        fetchImpl,
      }),
      fetchRaydiumMarket(mint, env, fetchImpl),
      fetchBirdeyePriceUsd(mint, env, fetchImpl),
    ]);
    const prices = [
      priceOf(brief.pair?.priceUsd),
      raydium.priceUsd != null && raydium.priceUsd > 0 ? raydium.priceUsd : null,
      birdeye.priceUsd != null && birdeye.priceUsd > 0 ? birdeye.priceUsd : null,
    ].filter((value): value is number => value != null);
    let conflict = "none";
    if (prices.length >= 2) {
      const max = Math.max(...prices);
      const min = Math.min(...prices);
      if (max > 0 && (max - min) / max > 0.15) conflict = "price_disagreement";
    }
    const liveSources = [brief.ok, raydium.ok, birdeye.ok].filter(Boolean).length;
    const confidence = conflict !== "none" ? "low" : liveSources >= 2 ? "high" : liveSources === 1 ? "medium" : "low";
    const meta = `asOf=${new Date().toISOString()} sources=DexScreener:${brief.ok ? brief.freshness : "UNAVAILABLE"},Raydium:${raydium.ok ? raydium.freshness : "UNAVAILABLE"},Birdeye:${birdeye.freshness} confidence=${confidence} conflict=${conflict}`;
    if (brief.ok) {
      return {
        note: clip(asProviderData(`Market specialist ${meta} ${brief.summary} ${raydium.summary} ${birdeye.summary}`)),
        freshness: brief.freshness === "CACHED" ? "CACHED" : "LIVE",
      };
    }
    if (raydium.ok || birdeye.ok) {
      return {
        note: clip(asProviderData(`Market specialist ${meta} ${raydium.summary} ${birdeye.summary}`)),
        freshness: raydium.freshness === "CACHED" || birdeye.freshness === "CACHED" ? "CACHED" : "LIVE",
      };
    }
    return {
      note: `Market specialist: UNAVAILABLE — ${meta}. DexScreener did not return Solana pairs for ${mint}. ${raydium.summary} ${birdeye.summary} Do not invent prices.`,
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
      const [screen, rug, holders] = await Promise.all([
        assessSwap(mint, fetchImpl, new Date(), env),
        fetchRugcheckSummary(mint, env, fetchImpl),
        measureHolderConcentration(mint, env, fetchImpl),
      ]);
      const unavailable = screen.reasons.includes("screening_unavailable");
      const note = [
        unavailable ? `[UNAVAILABLE] Security specialist GoPlus/SyNScan note.` : `[LIVE] Security specialist GoPlus/SyNScan note.`,
        `asOf=${screen.checkedAt}`,
        `mint=${mint}`,
        `allowedBuy=${screen.allowed}`,
        `listed=${screen.listed}`,
        `reasons=${screen.reasons.join(",") || "none"}`,
        `priceUsd=${screen.priceUsd ?? "unavailable"}`,
        screen.note,
        "A passing screen is not a guarantee the token is safe.",
      ].join(" ");
      return {
        note: clip(asProviderData(`${note} ${rug.summary} ${holders}`), 2400),
        freshness: unavailable ? "UNAVAILABLE" : "LIVE",
      };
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
    return { note: `History asOf=${new Date().toISOString()} ${formatMemoryHits(hits)}`, freshness: "CACHED" };
  } catch {
    return {
      note: "History specialist: UNAVAILABLE — memory lookup failed. Do not invent past results.",
      freshness: "UNAVAILABLE",
    };
  }
}

async function runSpecialists(
  packet: ResearchPacket,
  fetchImpl: typeof fetch,
  env: Record<string, string | undefined>,
): Promise<ResearchPacket> {
  const [market, security, history] = await Promise.all([
    fetchMarketNote(packet, fetchImpl, env),
    fetchSecurityNote(packet, fetchImpl, env),
    fetchHistoryNote(packet, env, fetchImpl),
  ]);
  const next: ResearchPacket = {
    ...packet,
    market: market.note,
    marketFreshness: market.freshness,
    security: security.note,
    securityFreshness: security.freshness,
    history: history.note,
    historyFreshness: history.freshness,
  };
  return {
    ...next,
    brief: [
      "RESEARCH COORDINATOR:",
      `Question: ${clip(next.question, 300)}`,
      `Mint: ${next.mint || "none"}`,
      `Market (${next.marketFreshness || "UNAVAILABLE"}): ${next.market}`,
      `Security (${next.securityFreshness || "UNAVAILABLE"}): ${next.security}`,
      `History (${next.historyFreshness || "UNAVAILABLE"}): ${next.history}`,
      "The specialists cannot trade, unpause the bot, or sign a wallet. UNAVAILABLE means unchecked — never invent a finding.",
    ].join("\n"),
  };
}

export async function coordinateResearchDetailed(
  input: Omit<ResearchPacket, "brief">,
  options: { fetchImpl?: typeof fetch; env?: Record<string, string | undefined> } = {},
): Promise<ResearchResult> {
  const started = Date.now();
  const fetchImpl = options.fetchImpl || fetch;
  const env = options.env || process.env;
  const mint = input.mint ?? extractMint(input.question, `${input.market}\n${input.security}`);
  const cacheable = fetchImpl === fetch && Boolean(mint) && !input.market && !input.security;
  const cacheKey = `research:${mint}:${input.question.slice(0, 180)}:${(input.history || "").slice(0, 80)}`;
  if (cacheable) {
    const hit = researchCache.get(cacheKey);
    if (hit && Date.now() - hit.at < 15_000) return { ...hit.result, latencyMs: Date.now() - started };
  }
  const result = await runSpecialists(
    {
      ...input,
      mint,
      brief: "",
      startedAtMs: started,
    },
    fetchImpl,
    env,
  );
  const latencyMs = Date.now() - started;
  const out: ResearchResult = {
    brief: result.brief,
    mint,
    marketFreshness: result.marketFreshness || "UNAVAILABLE",
    securityFreshness: result.securityFreshness || "UNAVAILABLE",
    historyFreshness: result.historyFreshness || "UNAVAILABLE",
    latencyMs,
  };
  if (cacheable) researchCache.set(cacheKey, { at: Date.now(), result: out });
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
