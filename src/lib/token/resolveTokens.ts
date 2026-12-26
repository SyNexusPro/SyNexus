import type { Token } from "../../data/tokens";
import { noteProviderHealth } from "../synexus/eventBus";
import { canonicalSolanaByMint, canonicalSolanaMint } from "./canonicalTokens";
import { matchPumpFun, type FormingCoin } from "./formingCoins";
import { mergeResolvedTokens } from "./mergeResolvedTokens";
import { addressesMatch, coinGeckoContractMatches } from "./tokenIdentity";
import { type TokenSource, type UniversalToken } from "./universalToken";

export { mergeResolvedTokens };

const TIMEOUT_MS = 8_000;
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[a-fA-F0-9]{40}$/;

export function isSolanaMint(value: string): boolean {
  return MINT.test(value.trim());
}

export function isAssetAddress(value: string): boolean {
  const q = value.trim();
  return isSolanaMint(q) || EVM.test(q);
}

type DexPair = {
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  priceUsd?: string | number;
  fdv?: number;
  volume?: { h24?: number };
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
  baseToken?: { address?: string; name?: string; symbol?: string };
};

function num(value: number | string | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "string" ? Number(value) : value;
  return Number.isFinite(n) ? n : null;
}

async function fetchJson(provider: string, url: string, init?: RequestInit): Promise<unknown> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (response.status === 429 && attempt < 2) {
        noteProviderHealth(provider, false, "HTTP 429");
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
        continue;
      }
      if (!response.ok) {
        noteProviderHealth(provider, false, `HTTP ${response.status}`);
        throw new Error(`${provider} HTTP ${response.status}`);
      }
      noteProviderHealth(provider, true);
      return await response.json();
    } catch (error) {
      lastError = error;
      noteProviderHealth(provider, false, error instanceof Error ? error.message : "request failed");
      if (attempt < 2 && /429|timeout|network|fetch/i.test(error instanceof Error ? error.message : "")) {
        await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
        continue;
      }
      throw error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(`${provider} request failed`);
}

function fromPool(query: string, pool: Token[]): UniversalToken[] {
  const q = query.trim().toLowerCase();
  const upper = query.trim().toUpperCase();
  const now = Date.now();
  const hits: UniversalToken[] = [];
  for (const token of pool) {
    const mint = token.mintAddress?.trim();
    if (!mint) continue;
    const symbolHit = token.symbol.toUpperCase() === upper;
    const nameHit = token.name.toLowerCase().includes(q);
    const mintHit = mint.toLowerCase() === q;
    if (!symbolHit && !nameHit && !mintHit) continue;
    hits.push({
      chain: "solana",
      mint,
      pool: null,
      exchange: null,
      symbol: token.symbol,
      name: token.name,
      priceUsd: Number.isFinite(token.priceUsd) ? token.priceUsd : null,
      change24hPct: Number.isFinite(token.change24hPct) ? token.change24hPct : null,
      liquidityUsd: token.liquidityUsd ?? null,
      volume24hUsd: token.volume24hUsd ?? null,
      marketCapUsd: token.marketCapUsd ?? null,
      source: "synexus",
      sources: ["synexus"],
      fetchedAt: now,
      confidence: 0.45,
    });
  }
  return hits;
}

async function fromDex(query: string): Promise<UniversalToken[]> {
  const data = (await fetchJson(
    "dexscreener",
    `https://api.dexscreener.com/latest/dex/search/?q=${encodeURIComponent(query)}`,
  )) as { pairs?: DexPair[] };
  const now = Date.now();
  const hits: UniversalToken[] = [];
  const addressQuery = isAssetAddress(query) ? query.trim() : "";
  for (const pair of data.pairs ?? []) {
    const mint = pair.baseToken?.address?.trim();
    const chain = (pair.chainId || "").toLowerCase();
    if (!mint || !chain) continue;
    if (addressQuery && !addressesMatch(chain, mint, addressQuery)) continue;
    hits.push({
      chain,
      mint,
      pool: pair.pairAddress ?? null,
      exchange: pair.dexId ?? null,
      symbol: pair.baseToken?.symbol?.trim() || "???",
      name: pair.baseToken?.name?.trim() || pair.baseToken?.symbol?.trim() || "Unknown",
      priceUsd: num(pair.priceUsd),
      change24hPct: num(pair.priceChange?.h24),
      liquidityUsd: num(pair.liquidity?.usd),
      volume24hUsd: num(pair.volume?.h24),
      marketCapUsd: num(pair.fdv),
      source: "dexscreener",
      sources: ["dexscreener"],
      fetchedAt: now,
      confidence: 0.6,
    });
  }
  return hits;
}

async function fromGecko(query: string): Promise<UniversalToken[]> {
  const data = (await fetchJson(
    "geckoterminal",
    `https://api.geckoterminal.com/api/v2/search/pools?query=${encodeURIComponent(query)}`,
  )) as {
    data?: Array<{
      attributes?: {
        address?: string;
        name?: string;
        base_token_price_usd?: string;
        reserve_in_usd?: string;
      };
      relationships?: {
        base_token?: { data?: { id?: string } };
        dex?: { data?: { id?: string } };
        network?: { data?: { id?: string } };
      };
    }>;
  };
  const now = Date.now();
  const hits: UniversalToken[] = [];
  const addressQuery = isAssetAddress(query) ? query.trim() : "";
  for (const row of data.data ?? []) {
    const rawId = row.relationships?.base_token?.data?.id ?? "";
    const network = (row.relationships?.network?.data?.id || rawId.split("_")[0] || "").toLowerCase();
    const mint = rawId.includes("_") ? rawId.slice(rawId.indexOf("_") + 1) : "";
    if (!mint || !network) continue;
    if (addressQuery && !addressesMatch(network, mint, addressQuery)) continue;
    const name = row.attributes?.name?.trim() || "Unknown";
    const symbol = name.split("/")[0]?.trim() || "???";
    hits.push({
      chain: network,
      mint,
      pool: row.attributes?.address ?? null,
      exchange: row.relationships?.dex?.data?.id ?? null,
      symbol,
      name,
      priceUsd: num(row.attributes?.base_token_price_usd),
      change24hPct: null,
      liquidityUsd: num(row.attributes?.reserve_in_usd),
      volume24hUsd: null,
      marketCapUsd: null,
      source: "geckoterminal",
      sources: ["geckoterminal"],
      fetchedAt: now,
      confidence: 0.55,
    });
  }
  return hits;
}

async function fromGeckoMint(mint: string): Promise<UniversalToken[]> {
  const data = (await fetchJson(
    "geckoterminal",
    `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
  )) as {
    data?: Array<{
      attributes?: {
        address?: string;
        name?: string;
        base_token_price_usd?: string;
        reserve_in_usd?: string;
      };
      relationships?: {
        base_token?: { data?: { id?: string } };
        dex?: { data?: { id?: string } };
      };
    }>;
  };
  const now = Date.now();
  const hits: UniversalToken[] = [];
  for (const row of data.data ?? []) {
    const rawId = row.relationships?.base_token?.data?.id ?? "";
    const poolMint = rawId.includes("_") ? rawId.slice(rawId.indexOf("_") + 1) : mint;
    if (poolMint !== mint) continue;
    const name = row.attributes?.name?.trim() || "Unknown";
    const symbol = name.split("/")[0]?.trim() || "???";
    hits.push({
      chain: "solana",
      mint,
      pool: row.attributes?.address ?? null,
      exchange: row.relationships?.dex?.data?.id ?? null,
      symbol,
      name,
      priceUsd: num(row.attributes?.base_token_price_usd),
      change24hPct: null,
      liquidityUsd: num(row.attributes?.reserve_in_usd),
      volume24hUsd: null,
      marketCapUsd: null,
      source: "geckoterminal",
      sources: ["geckoterminal"],
      fetchedAt: now,
      confidence: 0.7,
    });
  }
  return hits;
}

function fromForming(coins: FormingCoin[], source: TokenSource): UniversalToken[] {
  const now = Date.now();
  return coins.map((coin) => ({
    chain: coin.chain,
    mint: coin.mint,
    pool: coin.pool,
    exchange: coin.exchange,
    symbol: coin.symbol,
    name: coin.name,
    priceUsd: coin.priceUsd,
    change24hPct: null,
    liquidityUsd: coin.liquidityUsd,
    volume24hUsd: null,
    marketCapUsd: coin.marketCapUsd,
    source,
    sources: [source],
    fetchedAt: now,
    confidence: source === "pumpfun" ? 0.5 : 0.55,
  }));
}

async function fromDexAddress(address: string): Promise<UniversalToken[]> {
  const data = (await fetchJson(
    "dexscreener",
    `https://api.dexscreener.com/latest/dex/tokens/${encodeURIComponent(address)}`,
  )) as { pairs?: DexPair[] };
  const now = Date.now();
  const hits: UniversalToken[] = [];
  for (const pair of data.pairs ?? []) {
    const mint = pair.baseToken?.address?.trim();
    const chain = (pair.chainId || "").toLowerCase();
    if (!mint || !chain) continue;
    if (mint.toLowerCase() !== address.trim().toLowerCase()) continue;
    hits.push({
      chain,
      mint,
      pool: pair.pairAddress ?? null,
      exchange: pair.dexId ?? null,
      symbol: pair.baseToken?.symbol?.trim() || "???",
      name: pair.baseToken?.name?.trim() || pair.baseToken?.symbol?.trim() || "Unknown",
      priceUsd: num(pair.priceUsd),
      change24hPct: num(pair.priceChange?.h24),
      liquidityUsd: num(pair.liquidity?.usd),
      volume24hUsd: num(pair.volume?.h24),
      marketCapUsd: num(pair.fdv),
      source: "dexscreener",
      sources: ["dexscreener"],
      fetchedAt: now,
      confidence: 0.7,
    });
  }
  return hits;
}

function fromCanonicalMint(mint: string): UniversalToken[] {
  const hit = canonicalSolanaByMint(mint);
  if (!hit || hit.kind !== "solana") return [];
  return [
    {
      chain: "solana",
      mint: hit.mint,
      pool: null,
      exchange: null,
      symbol: hit.symbol,
      name: hit.name,
      priceUsd: null,
      change24hPct: null,
      liquidityUsd: null,
      volume24hUsd: null,
      marketCapUsd: null,
      source: "synexus",
      sources: ["synexus"],
      fetchedAt: Date.now(),
      confidence: 0.5,
    },
  ];
}

async function fromCoinGeckoMint(mint: string): Promise<UniversalToken[]> {
  const data = (await fetchJson(
    "coingecko",
    `https://api.coingecko.com/api/v3/coins/solana/contract/${encodeURIComponent(mint)}`,
  )) as {
    symbol?: string;
    name?: string;
    platforms?: Record<string, string | null | undefined>;
    market_data?: {
      current_price?: { usd?: number };
      price_change_percentage_24h?: number;
      market_cap?: { usd?: number };
    };
  };
  if (!coinGeckoContractMatches("solana", mint, data.platforms)) return [];
  const symbol = data.symbol?.trim();
  const name = data.name?.trim();
  if (!symbol && !name) return [];
  return [
    {
      chain: "solana",
      mint,
      pool: null,
      exchange: null,
      symbol: (symbol || "???").toUpperCase(),
      name: name || symbol || "Unknown",
      priceUsd: num(data.market_data?.current_price?.usd),
      change24hPct: num(data.market_data?.price_change_percentage_24h),
      // CoinGecko TVL is not DEX pool liquidity, so liquidity stays unavailable here.
      liquidityUsd: null,
      volume24hUsd: null,
      marketCapUsd: num(data.market_data?.market_cap?.usd),
      source: "coingecko",
      sources: ["coingecko"],
      fetchedAt: Date.now(),
      confidence: 0.65,
    },
  ];
}

async function fromRpc(mint: string): Promise<UniversalToken | null> {
  const endpoint = import.meta.env.VITE_SOLANA_RPC_URL as string | undefined;
  if (!endpoint?.trim() || !isSolanaMint(mint)) return null;
  const data = (await fetchJson("solana-rpc", endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "getAccountInfo",
      params: [mint, { encoding: "base64" }],
    }),
  })) as { result?: { value?: unknown } | null };
  if (!data.result?.value) return null;
  return {
    chain: "solana",
    mint,
    pool: null,
    exchange: null,
    symbol: "UNKNOWN",
    name: "Unindexed mint",
    priceUsd: null,
    change24hPct: null,
    liquidityUsd: null,
    volume24hUsd: null,
    marketCapUsd: null,
    source: "rpc",
    sources: ["rpc"],
    fetchedAt: Date.now(),
    confidence: 0.3,
  };
}

function rank(rows: UniversalToken[], query: string): UniversalToken[] {
  const q = query.trim().toLowerCase();
  const upper = query.trim().toUpperCase();
  const mintQuery = isAssetAddress(query) ? query.trim().toLowerCase() : "";
  const verifiedMint = mintQuery ? null : canonicalSolanaMint(query);
  return [...rows].sort((a, b) => {
    const aMint = mintQuery && a.mint.toLowerCase() === mintQuery ? 1 : 0;
    const bMint = mintQuery && b.mint.toLowerCase() === mintQuery ? 1 : 0;
    if (aMint !== bMint) return bMint - aMint;
    const aVerified = verifiedMint && a.mint === verifiedMint ? 1 : 0;
    const bVerified = verifiedMint && b.mint === verifiedMint ? 1 : 0;
    if (aVerified !== bVerified) return bVerified - aVerified;
    const aSym = a.symbol.toUpperCase() === upper ? 1 : 0;
    const bSym = b.symbol.toUpperCase() === upper ? 1 : 0;
    if (aSym !== bSym) return bSym - aSym;
    const aName = a.name.toLowerCase().includes(q) ? 1 : 0;
    const bName = b.name.toLowerCase().includes(q) ? 1 : 0;
    if (aName !== bName) return bName - aName;
    return (b.liquidityUsd ?? 0) - (a.liquidityUsd ?? 0);
  });
}

async function settle<T>(task: Promise<T>, fallback: T): Promise<T> {
  try {
    return await task;
  } catch {
    return fallback;
  }
}

/**
 * Search the local catalog, DexScreener, GeckoTerminal, and pump.fun together.
 * Address lookups also hit DexScreener's token endpoint on every chain it indexes.
 * One failed source returns nothing from that source. The others still return.
 * Every distinct chain+mint is kept. Symbol ties are not collapsed.
 */
export async function resolveTokens(query: string, pool: Token[] = []): Promise<UniversalToken[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  const tasks: Array<Promise<UniversalToken[]>> = [
    Promise.resolve(fromPool(q, pool)),
    settle(fromDex(q), []),
    settle(fromGecko(q), []),
    settle(matchPumpFun(q).then((rows) => fromForming(rows, "pumpfun")), []),
  ];
  if (isAssetAddress(q)) {
    tasks.push(settle(fromDexAddress(q), []));
  } else {
    // Search can omit the real token when copies crowd the ticker, so read the verified mint directly.
    const verifiedMint = canonicalSolanaMint(q);
    if (verifiedMint) {
      tasks.push(Promise.resolve(fromCanonicalMint(verifiedMint)));
      tasks.push(settle(fromDexAddress(verifiedMint), []));
    }
  }
  if (isSolanaMint(q)) {
    tasks.push(Promise.resolve(fromCanonicalMint(q)));
    tasks.push(settle(fromGeckoMint(q), []));
    tasks.push(settle(fromCoinGeckoMint(q), []));
    tasks.push(settle(fromRpc(q).then((row) => (row ? [row] : [])), []));
  } else {
    const verifiedMint = canonicalSolanaMint(q);
    if (verifiedMint) {
      tasks.push(settle(fromGeckoMint(verifiedMint), []));
      tasks.push(settle(fromCoinGeckoMint(verifiedMint), []));
    }
  }

  const groups = await Promise.all(tasks);
  return rank(mergeResolvedTokens(groups.flat()), q);
}

export function formatResolvedTokens(tokens: UniversalToken[], limit = 6): string {
  if (!tokens.length) return "No token matched that query on the sources that responded.";
  return tokens
    .slice(0, limit)
    .map((token) => {
      const price = token.priceUsd == null ? "price unavailable" : `$${token.priceUsd}`;
      const liq = token.liquidityUsd == null ? "liquidity unavailable" : `liq $${Math.round(token.liquidityUsd)}`;
      return `${token.symbol} on ${token.chain} · mint ${token.mint} · ${token.exchange ?? "exchange unknown"} · pool ${token.pool ?? "none"} · ${price} · ${liq} · sources ${token.sources.join(", ")} · confidence ${token.confidence.toFixed(2)} · fetched ${new Date(token.fetchedAt).toISOString()}`;
    })
    .join("\n");
}
