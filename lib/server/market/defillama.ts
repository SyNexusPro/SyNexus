/**
 * DefiLlama public API — TVL / protocol / chain context (no SDK, no paid plan).
 * Base URL from DEFILLAMA_API_URL (default https://api.llama.fi).
 * Never invent TVL. Missing reads stay UNAVAILABLE.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 120_000;
export const DEFAULT_DEFILLAMA_API_URL = "https://api.llama.fi";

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

type LlamaChain = { name?: string; tvl?: number };

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** Normalize owner-supplied base; correct the common .file typo for .fi. */
export function defillamaApiBase(env: Record<string, string | undefined> = process.env): string {
  let raw = (env.DEFILLAMA_API_URL || DEFAULT_DEFILLAMA_API_URL).trim().replace(/\/$/, "");
  if (!raw) raw = DEFAULT_DEFILLAMA_API_URL;
  // Typo guard: api.llama.file does not resolve; official host is api.llama.fi
  raw = raw.replace(/^(https:\/\/api\.llama)\.file\b/i, "$1.fi");
  if (!raw.startsWith("https://")) return DEFAULT_DEFILLAMA_API_URL;
  return raw;
}

export function defillamaConfigured(env: Record<string, string | undefined> = process.env): boolean {
  // Public API — always usable; env URL is an optional override.
  void env;
  return true;
}

function protocolsUrl(env: Record<string, string | undefined>): string {
  return `${defillamaApiBase(env)}/protocols`;
}

function chainsUrl(env: Record<string, string | undefined>): string {
  return `${defillamaApiBase(env)}/v2/chains`;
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

async function fetchChainBrief(
  query: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<DefiLlamaProtocolBrief | null> {
  const res = await fetchWithRetry(
    chainsUrl(env),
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

/** Look up a protocol or chain by name/symbol. Uses DEFILLAMA_API_URL when set. */
export async function fetchDefiLlamaProtocolBrief(
  query: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<DefiLlamaProtocolBrief> {
  const key = `defillama:protocol:${defillamaApiBase(env)}:${query.trim().toLowerCase()}`;
  const cached = cacheGetJson<DefiLlamaProtocolBrief>(key);
  if (cached) return { ...cached, freshness: "CACHED" };

  try {
    const chain = await fetchChainBrief(query, env, fetchImpl).catch(() => null);
    if (chain?.ok) {
      cacheSetJson(key, chain, CACHE_TTL_MS);
      return chain;
    }

    const res = await fetchWithRetry(
      protocolsUrl(env),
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
        summary: `DefiLlama: UNAVAILABLE (HTTP ${res.status} via ${defillamaApiBase(env)}). Do not invent TVL.`,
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

/** Solana-primary chain TVL helper for cross-verify / Alexis. */
export async function fetchDefiLlamaSolanaBrief(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<DefiLlamaProtocolBrief> {
  return fetchDefiLlamaProtocolBrief("solana", env, fetchImpl);
}
