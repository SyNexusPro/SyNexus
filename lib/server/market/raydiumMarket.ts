/**
 * Raydium API v3 market snapshot — price, liquidity, and 24h volume.
 * Docs: https://docs.raydium.io/api-reference/api-v3/overview
 * Public read-only endpoints. No API key. No live trading.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 20_000;
const OFFICIAL_MAINNET = "https://api-v3.raydium.io";

export type RaydiumMarketSnapshot = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  mint: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volume24hUsd: number | null;
  poolId: string | null;
  summary: string;
  liveTrading: false;
};

export function raydiumApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.RAYDIUM_API_URL || "").trim().replace(/\/$/, "");
  if (!raw.startsWith("https://")) return OFFICIAL_MAINNET;
  try {
    const host = new URL(raw).hostname;
    if (host === "api-v3.raydium.io" || host === "api-v3-devnet.raydium.io") return raw;
  } catch {
    return OFFICIAL_MAINNET;
  }
  return OFFICIAL_MAINNET;
}

function unavailable(mint: string, reason: string): RaydiumMarketSnapshot {
  return {
    ok: false,
    freshness: "UNAVAILABLE",
    mint,
    priceUsd: null,
    liquidityUsd: null,
    volume24hUsd: null,
    poolId: null,
    summary: `Raydium: UNAVAILABLE — ${reason}. Do not invent price, liquidity, or volume.`,
    liveTrading: false,
  };
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

export async function fetchRaydiumMarket(
  mint: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<RaydiumMarketSnapshot> {
  const token = mint.trim();
  if (!token) return unavailable(token, "empty mint");
  const cacheKey = `raydium:market:solana:${token}`;
  const liveFetch = fetchImpl === fetch;
  const cached = liveFetch ? cacheGetJson<RaydiumMarketSnapshot>(cacheKey, CACHE_TTL_MS) : null;
  if (cached) return { ...cached, freshness: "CACHED" };

  const base = raydiumApiBase(env);
  try {
    const [priceRes, poolRes] = await Promise.all([
      fetchWithRetry(
        `${base}/mint/price?mints=${encodeURIComponent(token)}`,
        { headers: { accept: "application/json" }, timeoutMs: 12_000, retries: 2 },
        fetchImpl,
      ),
      fetchWithRetry(
        `${base}/pools/info/mint?mint1=${encodeURIComponent(token)}&poolType=all&poolSortField=liquidity&sortType=desc&pageSize=5&page=1`,
        { headers: { accept: "application/json" }, timeoutMs: 12_000, retries: 2 },
        fetchImpl,
      ),
    ]);

    if (priceRes.status === 429 || poolRes.status === 429) {
      return unavailable(token, "rate limited");
    }
    if (!priceRes.ok && !poolRes.ok) {
      return unavailable(token, `HTTP ${priceRes.status}/${poolRes.status}`);
    }

    const priceBody = priceRes.ok ? ((await priceRes.json()) as { success?: boolean; data?: Record<string, unknown> }) : null;
    const poolBody = poolRes.ok
      ? ((await poolRes.json()) as { success?: boolean; data?: { data?: Array<Record<string, unknown>> } })
      : null;

    const priceUsd = priceBody?.success === false ? null : num(priceBody?.data?.[token]);
    const pools = poolBody?.success === false ? [] : Array.isArray(poolBody?.data?.data) ? poolBody.data.data : [];
    const top = pools[0];
    const liquidityUsd = top ? num(top.tvl) : null;
    const day = top?.day && typeof top.day === "object" ? (top.day as { volume?: unknown }) : null;
    const volume24hUsd = day ? num(day.volume) : null;
    const poolId = top && typeof top.id === "string" ? top.id : null;

    if (priceUsd == null && liquidityUsd == null && volume24hUsd == null) {
      return unavailable(token, "no Raydium market fields returned");
    }

    const out: RaydiumMarketSnapshot = {
      ok: true,
      freshness: "LIVE",
      mint: token,
      priceUsd,
      liquidityUsd,
      volume24hUsd,
      poolId,
      summary: [
        `[LIVE] Raydium ${token}`,
        `priceUsd=${priceUsd ?? "n/a"}`,
        `liquidityUsd=${liquidityUsd ?? "n/a"}`,
        `volume24hUsd=${volume24hUsd ?? "n/a"}`,
        "Read-only market data. No live trading.",
      ].join(" "),
      liveTrading: false,
    };
    if (liveFetch) cacheSetJson(cacheKey, out);
    return out;
  } catch (err) {
    return unavailable(token, err instanceof Error ? err.message : "error");
  }
}
