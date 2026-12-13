/**
 * DefiLlama public API — TVL / protocol context only (no SDK, no paid plan).
 * Never invent TVL. Missing reads stay UNAVAILABLE.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 120_000;
const PROTOCOLS_URL = "https://api.llama.fi/protocols";
const CHAINS_URL = "https://api.llama.fi/v2/chains";

export type DefiLlamaProtocolBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  provider: "defillama";
  name: string | null;
  symbol: string | null;
  tvlUsd: number | null;
  chainTvls: Record<string, number> | null;
  summary: string;
  liveTrading: false;
};

type LlamaProtocol = {
  name?: string;
  symbol?: string;
  tvl?: number;
  chainTvls?: Record<string, number>;
  chains?: string[];
  category?: string;
};

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function matchProtocol(rows: LlamaProtocol[], query: string): LlamaProtocol | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const exact =
    rows.find((row) => (row.symbol || "").toLowerCase() === q) ||
    rows.find((row) => (row.name || "").toLowerCase() === q);
  if (exact) return exact;
  return (
    rows.find((row) => (row.name || "").toLowerCase().includes(q) || (row.symbol || "").toLowerCase().includes(q)) ||
    null
  );
}

type LlamaChain = { name?: string; tvl?: number };

async function fetchChainBrief(
  query: string,
  fetchImpl: typeof fetch,
): Promise<DefiLlamaProtocolBrief | null> {
  const res = await fetchWithRetry(
    CHAINS_URL,
    { method: "GET", headers: { accept: "application/json" }, timeoutMs: 12_000, retries: 1 },
    fetchImpl,
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as LlamaChain[];
  if (!Array.isArray(rows)) return null;
  const q = query.trim().toLowerCase();
  const hit =
    rows.find((row) => (row.name || "").toLowerCase() === q) ||
    rows.find((row) => (row.name || "").toLowerCase().includes(q));
  if (!hit) return null;
  const tvlUsd = num(hit.tvl);
  return {
    ok: tvlUsd != null,
    freshness: "LIVE",
    provider: "defillama",
    name: hit.name || null,
    symbol: null,
    tvlUsd,
    chainTvls: null,
    summary:
      tvlUsd != null
        ? `DefiLlama LIVE: chain ${hit.name} TVL ≈ $${Math.round(tvlUsd).toLocaleString()} (advisory macro context, not token safety).`
        : `DefiLlama LIVE: chain ${hit.name || query} found but TVL missing.`,
    liveTrading: false,
  };
}

/** Look up a protocol or chain by name/symbol. Public free endpoint; cached. */
export async function fetchDefiLlamaProtocolBrief(
  query: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<DefiLlamaProtocolBrief> {
  void env;
  const key = `defillama:protocol:${query.trim().toLowerCase()}`;
  const cached = cacheGetJson<DefiLlamaProtocolBrief>(key);
  if (cached) return { ...cached, freshness: "CACHED" };

  try {
    // Chains (Solana/Ethereum/…) live on /v2/chains — try first for common chain names.
    const chain = await fetchChainBrief(query, fetchImpl).catch(() => null);
    if (chain?.ok) {
      cacheSetJson(key, chain, CACHE_TTL_MS);
      return chain;
    }

    const res = await fetchWithRetry(
      PROTOCOLS_URL,
      { method: "GET", headers: { accept: "application/json" }, timeoutMs: 12_000, retries: 1 },
      fetchImpl,
    );
    if (!res.ok) {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "defillama",
        name: null,
        symbol: null,
        tvlUsd: null,
        chainTvls: null,
        summary: `DefiLlama: UNAVAILABLE (HTTP ${res.status}). Do not invent TVL.`,
        liveTrading: false,
      };
    }
    const rows = (await res.json()) as LlamaProtocol[];
    if (!Array.isArray(rows)) {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "defillama",
        name: null,
        symbol: null,
        tvlUsd: null,
        chainTvls: null,
        summary: "DefiLlama: UNAVAILABLE (unexpected payload). Do not invent TVL.",
        liveTrading: false,
      };
    }
    const hit = matchProtocol(rows, query);
    if (!hit) {
      const miss: DefiLlamaProtocolBrief = chain || {
        ok: false,
        freshness: "LIVE",
        provider: "defillama",
        name: null,
        symbol: null,
        tvlUsd: null,
        chainTvls: null,
        summary: `DefiLlama: no protocol/chain match for "${query.trim()}". TVL unavailable.`,
        liveTrading: false,
      };
      cacheSetJson(key, miss, CACHE_TTL_MS);
      return miss;
    }
    const tvlUsd = num(hit.tvl);
    const brief: DefiLlamaProtocolBrief = {
      ok: tvlUsd != null,
      freshness: "LIVE",
      provider: "defillama",
      name: hit.name || null,
      symbol: hit.symbol || null,
      tvlUsd,
      chainTvls: hit.chainTvls && typeof hit.chainTvls === "object" ? hit.chainTvls : null,
      summary:
        tvlUsd != null
          ? `DefiLlama LIVE: ${hit.name || query} TVL ≈ $${Math.round(tvlUsd).toLocaleString()} (advisory macro context, not token safety).`
          : `DefiLlama LIVE: ${hit.name || query} found but TVL missing.`,
      liveTrading: false,
    };
    cacheSetJson(key, brief, CACHE_TTL_MS);
    return brief;
  } catch (err) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "defillama",
      name: null,
      symbol: null,
      tvlUsd: null,
      chainTvls: null,
      summary: `DefiLlama: UNAVAILABLE (${err instanceof Error ? err.message : "error"}). Do not invent TVL.`,
      liveTrading: false,
    };
  }
}
