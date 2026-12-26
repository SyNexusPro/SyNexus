/**
 * Official DEX Screener API client for Titan AI (Hera / Alexis / SynScan / dashboard).
 * Docs: https://docs.dexscreener.com/api/reference
 * Solana-primary; multichain supported. Read-only. No live trading.
 * Upgrade of the existing module — do not duplicate as a parallel client.
 */
import { setDefaultResultOrder } from "node:dns";

// Node undici can hang on DexScreener when IPv6 is preferred but unreachable.
try {
  setDefaultResultOrder("ipv4first");
} catch {
  /* older Node / non-Node runtimes */
}

export const WRAPPED_SOL_MINT = "So11111111111111111111111111111111111111112";

export const DEFAULT_DEXSCREENER_API_URL = "https://api.dexscreener.com";

export type DexTokenRef = {
  url?: string;
  chainId?: string;
  tokenAddress?: string;
  description?: string;
  claimDate?: string;
  icon?: string;
  header?: string | null;
  links?: Array<{ type?: string; label?: string; url?: string }>;
};

export type DexPair = {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  pairCreatedAt?: number;
  priceUsd?: string | number;
  priceNative?: string;
  txns?: {
    h24?: { buys?: number; sells?: number };
    h6?: { buys?: number; sells?: number };
    h1?: { buys?: number; sells?: number };
    m5?: { buys?: number; sells?: number };
  };
  volume?: { h24?: number; h6?: number; h1?: number; m5?: number };
  priceChange?: { h24?: number; h6?: number; h1?: number; m5?: number };
  liquidity?: { usd?: number; base?: number; quote?: number };
  fdv?: number;
  marketCap?: number;
  boosts?: { active?: number };
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { address?: string; name?: string; symbol?: string };
  info?: { socials?: unknown[]; websites?: unknown[]; imageUrl?: string };
  labels?: string[];
};

export type DexBoost = {
  url?: string;
  chainId?: string;
  tokenAddress?: string;
  amount?: number;
  totalAmount?: number;
  icon?: string;
  header?: string;
  description?: string;
};

export type DexMeta = {
  name?: string;
  slug?: string;
  description?: string;
  marketCap?: number;
  liquidity?: number;
  volume?: number;
  tokenCount?: number;
};

export type DexOrderStatus = {
  type?: string;
  status?: string;
  paymentTimestamp?: number;
};

type CacheEntry = { at: number; payload: unknown };
type DexReadFreshness = "LIVE" | "CACHED";
type RateBucket = { count: number; resetAt: number };

const cache = new Map<string, CacheEntry>();
const staleCache = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const readFreshness = new Map<string, DexReadFreshness>();
const pairReadFreshness = new Map<string, DexReadFreshness>();
const CACHE_TTL_MS = 8_000;
const STALE_TTL_MS = 90_000;
const CACHE_MAX = 500;
const rateBucket: RateBucket = { count: 0, resetAt: 0 };
/** Soft ceiling under DexScreener's ~60/min class limits. */
const RATE_LIMIT = 55;
const RATE_WINDOW_MS = 60_000;
const BATCH = 30;

export function expireDexScreenerFreshCacheForTest(): void {
  cache.clear();
}

export function resetDexScreenerClientState(): void {
  cache.clear();
  staleCache.clear();
  inflight.clear();
  readFreshness.clear();
  pairReadFreshness.clear();
  rateBucket.count = 0;
  rateBucket.resetAt = 0;
}

export function dexscreenerApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.DEXSCREENER_API_URL || DEFAULT_DEXSCREENER_API_URL).trim().replace(/\/$/, "");
  return raw.startsWith("https://") ? raw : DEFAULT_DEXSCREENER_API_URL;
}

function cacheGet<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.payload as T;
}

function cacheSet(key: string, payload: unknown): void {
  if (cache.size >= CACHE_MAX) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  const entry = { at: Date.now(), payload };
  cache.set(key, entry);
  staleCache.set(key, entry);
}

function staleGet<T>(key: string): T | null {
  const hit = staleCache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > STALE_TTL_MS) {
    staleCache.delete(key);
    return null;
  }
  return hit.payload as T;
}

function retryDelayMs(response: Response | null, attempt: number): number {
  const header = response?.headers.get("retry-after");
  const retryAfter = header ? Number(header) : NaN;
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(8_000, retryAfter * 1000);
  return Math.min(4_000, 400 * 2 ** attempt);
}

function takeRate(): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  if (!rateBucket.resetAt || now >= rateBucket.resetAt) {
    rateBucket.count = 1;
    rateBucket.resetAt = now + RATE_WINDOW_MS;
    return { ok: true };
  }
  if (rateBucket.count >= RATE_LIMIT) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((rateBucket.resetAt - now) / 1000)) };
  }
  rateBucket.count += 1;
  return { ok: true };
}

export function dexUrl(
  path: string,
  env: Record<string, string | undefined> = process.env,
): string {
  const base = dexscreenerApiBase(env);
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}

export const DEX_SOLANA_DISCOVERY_FEEDS = [
  "/token-boosts/top/v1",
  "/token-boosts/latest/v1",
  "/token-profiles/latest/v1",
  "/token-profiles/recent-updates/v1",
  "/community-takeovers/latest/v1",
] as const;

export async function fetchDexJson(
  urlOrPath: string,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<unknown> {
  const url = urlOrPath.startsWith("http") ? urlOrPath : dexUrl(urlOrPath, env);
  const liveFetch = fetchImpl === fetch;
  const cached = liveFetch ? cacheGet<unknown>(url) : null;
  if (cached !== null) {
    readFreshness.set(url, "CACHED");
    return cached;
  }
  if (liveFetch) {
    const pending = inflight.get(url);
    if (pending) return pending;
  }

  const run = fetchDexJsonUncached(url, fetchImpl, liveFetch);
  if (liveFetch) {
    inflight.set(url, run);
    try {
      return await run;
    } finally {
      inflight.delete(url);
    }
  }
  return run;
}

async function fetchDexJsonUncached(url: string, fetchImpl: typeof fetch, liveFetch: boolean): Promise<unknown> {
  const rate = liveFetch ? takeRate() : { ok: true as const };
  if (!rate.ok) {
    const stale = liveFetch ? staleGet<unknown>(url) : null;
    if (stale !== null) {
      readFreshness.set(url, "CACHED");
      return stale;
    }
    throw new Error(`dexscreener_rate_limited:${rate.retryAfterSec}`);
  }

  const heavy = /\/tokens\/v1\/|\/token-pairs\/v1\/|\/latest\/dex\/tokens\//.test(url);
  const timeoutMs = heavy ? 20_000 : 14_000;
  const retries = heavy ? 3 : 2;

  let response: Response;
  try {
    let lastErr: unknown = null;
    response = undefined as unknown as Response;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        response = await fetchImpl(url, {
          headers: {
            accept: "application/json",
            "user-agent": "SyNexusTitan/1.5 (DexScreener read-only)",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if ([408, 425, 429, 500, 502, 503, 504].includes(response.status) && attempt < retries) {
          await new Promise((r) => setTimeout(r, retryDelayMs(response, attempt)));
          continue;
        }
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        if (attempt >= retries) break;
        await new Promise((r) => setTimeout(r, retryDelayMs(null, attempt)));
      }
    }
    if (lastErr || !response) {
      throw lastErr instanceof Error ? lastErr : new Error("dexscreener_unreachable");
    }
  } catch (err) {
    const stale = liveFetch ? staleGet<unknown>(url) : null;
    if (stale !== null) {
      readFreshness.set(url, "CACHED");
      return stale;
    }
    throw new Error(`dexscreener_unreachable:${err instanceof Error ? err.message : "error"}`);
  }
  if (response.status === 429) {
    const stale = liveFetch ? staleGet<unknown>(url) : null;
    if (stale !== null) {
      readFreshness.set(url, "CACHED");
      return stale;
    }
    throw new Error("dexscreener_rate_limited:60");
  }
  if (!response.ok) throw new Error(`dexscreener_${response.status}`);
  const payload = await response.json();
  if (liveFetch) cacheSet(url, payload);
  readFreshness.set(url, "LIVE");
  return payload;
}

export function pairsFromDexPayload(data: unknown): DexPair[] {
  if (Array.isArray(data)) return data as DexPair[];
  if (data && typeof data === "object" && Array.isArray((data as { pairs?: unknown }).pairs)) {
    return (data as { pairs: DexPair[] }).pairs;
  }
  return [];
}

function solanaRefs(rows: unknown): DexTokenRef[] {
  if (!Array.isArray(rows)) return [];
  return (rows as DexTokenRef[]).filter(
    (row) => (row.chainId || "").toLowerCase() === "solana" && Boolean(row.tokenAddress?.trim()),
  );
}

function chainRefs(rows: unknown): DexTokenRef[] {
  if (!Array.isArray(rows)) return [];
  return (rows as DexTokenRef[]).filter(
    (row) => Boolean(row.chainId?.trim()) && Boolean(row.tokenAddress?.trim()),
  );
}

/** Prefer Solana pairs by liquidity, then volume. */
export function pickBestPair(pairs: DexPair[], preferChain = "solana"): DexPair | null {
  const filtered = pairs.filter((p) =>
    preferChain ? (p.chainId || "").toLowerCase() === preferChain.toLowerCase() : true,
  );
  const pool = filtered.length ? filtered : pairs;
  if (!pool.length) return null;
  return [...pool].sort((a, b) => {
    const liq = (Number(b.liquidity?.usd) || 0) - (Number(a.liquidity?.usd) || 0);
    if (liq !== 0) return liq;
    return (Number(b.volume?.h24) || 0) - (Number(a.volume?.h24) || 0);
  })[0]!;
}

/** Solana mints from discovery feeds, newest-style lists first. */
export async function collectSolanaMints(
  limit = 30,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<string[]> {
  const seen = new Set<string>();
  const mints: string[] = [];
  for (const path of DEX_SOLANA_DISCOVERY_FEEDS) {
    try {
      const rows = solanaRefs(await fetchDexJson(path, fetchImpl, env));
      for (const row of rows) {
        const mint = row.tokenAddress!.trim();
        if (mint === WRAPPED_SOL_MINT || seen.has(mint)) continue;
        seen.add(mint);
        mints.push(mint);
        if (mints.length >= limit) return mints;
      }
    } catch {
      /* one feed failing should not blank the tape */
    }
  }
  return mints;
}

export async function fetchDexTokenRefs(
  urls: readonly string[],
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexTokenRef[]> {
  const out: DexTokenRef[] = [];
  for (const url of urls) {
    try {
      out.push(...solanaRefs(await fetchDexJson(url, fetchImpl, env)));
    } catch {
      /* optional feed */
    }
  }
  return out;
}

export async function fetchDexTokenRefsAllChains(
  urls: readonly string[],
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexTokenRef[]> {
  const out: DexTokenRef[] = [];
  for (const url of urls) {
    try {
      out.push(...chainRefs(await fetchDexJson(url, fetchImpl, env)));
    } catch {
      /* optional feed */
    }
  }
  return out;
}

/** Token pairs with failover: tokens/v1 → token-pairs/v1 → latest/dex/tokens. */
export async function fetchPairsForToken(
  address: string,
  chainId = "solana",
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexPair[]> {
  const token = address.trim();
  if (!token) return [];
  const chain = chainId.trim().toLowerCase() || "solana";
  const attempts = [
    `/tokens/v1/${encodeURIComponent(chain)}/${encodeURIComponent(token)}`,
    `/token-pairs/v1/${encodeURIComponent(chain)}/${encodeURIComponent(token)}`,
    `/latest/dex/tokens/${encodeURIComponent(token)}`,
  ];
  let lastError: Error | null = null;
  let sawHttpOk = false;
  for (const path of attempts) {
    try {
      const data = await fetchDexJson(path, fetchImpl, env);
      sawHttpOk = true;
      const pairs = pairsFromDexPayload(data).filter((p) =>
        chain === "any" ? true : (p.chainId || "").toLowerCase() === chain,
      );
      if (pairs.length) {
        pairReadFreshness.set(token, readFreshness.get(dexUrl(path, env)) ?? "LIVE");
        return pairs;
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }
  if (!sawHttpOk && lastError) throw lastError;
  return [];
}

/** All Solana pairs for these mints via tokens/v1 with batching. */
export async function fetchPairsForMints(
  mints: string[],
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexPair[]> {
  const unique = [...new Set(mints.map((mint) => mint.trim()).filter(Boolean))];
  const pairs: DexPair[] = [];
  for (let i = 0; i < unique.length; i += BATCH) {
    const batch = unique.slice(i, i + BATCH);
    try {
      const data = await fetchDexJson(
        `/tokens/v1/solana/${batch.map(encodeURIComponent).join(",")}`,
        fetchImpl,
        env,
      );
      for (const pair of pairsFromDexPayload(data)) {
        if ((pair.chainId || "").toLowerCase() !== "solana") continue;
        pairs.push(pair);
      }
    } catch {
      // Fail over per-mint
      for (const mint of batch) {
        pairs.push(...(await fetchPairsForToken(mint, "solana", fetchImpl, env)));
      }
    }
  }
  return pairs;
}

export async function searchDexPairs(
  query: string,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexPair[]> {
  const q = query.trim();
  if (!q) return [];
  try {
    const data = await fetchDexJson(
      `/latest/dex/search?q=${encodeURIComponent(q)}`,
      fetchImpl,
      env,
    );
    return pairsFromDexPayload(data);
  } catch {
    return [];
  }
}

export async function fetchTokenBoosts(
  which: "latest" | "top" = "latest",
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexBoost[]> {
  try {
    const data = await fetchDexJson(`/token-boosts/${which}/v1`, fetchImpl, env);
    return Array.isArray(data) ? (data as DexBoost[]) : [];
  } catch {
    return [];
  }
}

export async function fetchTokenProfiles(
  which: "latest" | "recent-updates" = "latest",
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexTokenRef[]> {
  const path =
    which === "latest" ? "/token-profiles/latest/v1" : "/token-profiles/recent-updates/v1";
  try {
    const data = await fetchDexJson(path, fetchImpl, env);
    return chainRefs(data);
  } catch {
    return [];
  }
}

export async function fetchTrendingMetas(
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexMeta[]> {
  try {
    const data = await fetchDexJson("/metas/trending/v1", fetchImpl, env);
    return Array.isArray(data) ? (data as DexMeta[]) : [];
  } catch {
    return [];
  }
}

export async function fetchPaidOrders(
  chainId: string,
  tokenAddress: string,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<DexOrderStatus[]> {
  try {
    const data = await fetchDexJson(
      `/orders/v1/${encodeURIComponent(chainId)}/${encodeURIComponent(tokenAddress)}`,
      fetchImpl,
      env,
    );
    if (Array.isArray(data)) return data as DexOrderStatus[];
    if (data && typeof data === "object") {
      const row = data as { orders?: DexOrderStatus[]; boosts?: DexOrderStatus[] };
      const orders = Array.isArray(row.orders) ? row.orders : [];
      const boosts = Array.isArray(row.boosts)
        ? row.boosts.map((b) => ({
            type: "boost",
            status: "paid",
            paymentTimestamp: (b as { paymentTimestamp?: number }).paymentTimestamp,
          }))
        : [];
      return [...orders, ...boosts];
    }
    return [];
  } catch {
    return [];
  }
}

export function bestPairByMint(pairs: DexPair[]): Map<string, DexPair> {
  const best = new Map<string, DexPair>();
  for (const pair of pairs) {
    const mint = pair.baseToken?.address?.trim();
    if (!mint || mint === WRAPPED_SOL_MINT) continue;
    const symbol = pair.baseToken?.symbol?.trim().toUpperCase();
    if (!symbol || symbol === "SOL" || symbol === "WSOL") continue;
    const prev = best.get(mint);
    const liq = Number(pair.liquidity?.usd) || 0;
    const prevLiq = Number(prev?.liquidity?.usd) || 0;
    if (!prev || liq > prevLiq) best.set(mint, pair);
  }
  return best;
}

export type DexMarketBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  provider: "dexscreener";
  chainId: string;
  address: string;
  summary: string;
  pair: DexPair | null;
  boostActive: number | null;
  paidOrders: DexOrderStatus[];
  solanaPrimary: true;
  liveTrading: false;
};

function clip(value: string, max = 1600): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : "";
}

/** Compact market note for Hera / Alexis / SynScan cross-checks. */
export async function buildDexMarketBrief(input: {
  address: string;
  chainId?: string;
  question?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<DexMarketBrief> {
  const env = input.env || process.env;
  const fetchImpl = input.fetchImpl || fetch;
  const chainId = (input.chainId || "solana").toLowerCase();
  const address = input.address.trim();
  const base = {
    provider: "dexscreener" as const,
    chainId,
    address,
    solanaPrimary: true as const,
    liveTrading: false as const,
  };

  try {
    const [pairs, boostsLatest, boostsTop, orders] = await Promise.all([
      fetchPairsForToken(address, chainId, fetchImpl, env),
      fetchTokenBoosts("latest", fetchImpl, env),
      fetchTokenBoosts("top", fetchImpl, env),
      fetchPaidOrders(chainId, address, fetchImpl, env),
    ]);
    const identityPairs = pairs.filter((candidate) => {
      const base = candidate.baseToken?.address?.trim();
      if (!base) return false;
      return chainId === "solana" ? base === address : base.toLowerCase() === address.toLowerCase();
    });
    const pair = pickBestPair(identityPairs, chainId);
    const readState = pairReadFreshness.get(address) ?? "LIVE";
    if (!pair) {
      return {
        ...base,
        ok: false,
        freshness: "UNAVAILABLE",
        summary: `DexScreener: UNAVAILABLE — no pairs for ${address} on ${chainId}. Do not invent prices.`,
        pair: null,
        boostActive: null,
        paidOrders: orders,
      };
    }

    const boostHit = [...boostsLatest, ...boostsTop].find(
      (b) =>
        (b.chainId || "").toLowerCase() === chainId &&
        (b.tokenAddress || "").toLowerCase() === address.toLowerCase(),
    );
    const boostActive =
      pair.boosts?.active != null
        ? Number(pair.boosts.active)
        : boostHit
          ? Number(boostHit.amount || boostHit.totalAmount || 1)
          : null;
    const buys = pair.txns?.h24?.buys ?? null;
    const sells = pair.txns?.h24?.sells ?? null;
    const paid = orders.filter((o) => /paid|approved|completed/i.test(String(o.status || o.type || "")));

    return {
      ...base,
      ok: true,
      freshness: readState,
      pair,
      boostActive,
      paidOrders: orders,
      summary: clip(
        [
          `[${readState}] DexScreener ${pair.baseToken?.symbol || "?"} (${pair.baseToken?.name || "unnamed"}) on ${pair.dexId || "dex"} / ${pair.chainId}.`,
          `address=${address}`,
          `priceUsd=${pair.priceUsd ?? "n/a"}`,
          `liquidityUsd=${pair.liquidity?.usd ?? "n/a"}`,
          `marketCap=${pair.marketCap ?? pair.fdv ?? "n/a"}`,
          `volume24h=${pair.volume?.h24 ?? "n/a"}`,
          `change24h=${pair.priceChange?.h24 ?? "n/a"}`,
          buys != null || sells != null ? `txns24h buys=${buys ?? "?"} sells=${sells ?? "?"}` : "txns24h=n/a",
          boostActive != null ? `boostActive=${boostActive}` : "boostActive=none",
          paid.length ? `paidBoostOrProfile=${paid.length}` : "paidBoostOrProfile=none",
          "Snapshot only — not advice. Cross-check Helius/Birdeye/SynScan when available. No live trading.",
        ].join(" "),
      ),
    };
  } catch (err) {
    return {
      ...base,
      ok: false,
      freshness: "UNAVAILABLE",
      summary: `DexScreener: UNAVAILABLE — ${err instanceof Error ? err.message : "error"}. Do not invent prices.`,
      pair: null,
      boostActive: null,
      paidOrders: [],
    };
  }
}
