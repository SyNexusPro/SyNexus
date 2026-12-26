/**
 * Coin profile for Pulse detail pages — CoinGecko description + market context.
 * Key stays on the server when COINGECKO_API_KEY is set.
 * Identity is CoinGecko id or chain+contract. Ticker search is not used.
 */
import {
  coinGeckoContractMatches,
  coinProfileMatchesRequest,
  coingeckoPlatformId,
  normalizeAddress,
  normalizeChain,
  tokenIdentityKey,
} from "../../../src/lib/token/tokenIdentity.js";

export type CoinProfile = {
  id: string;
  symbol: string;
  name: string;
  description: string;
  imageUrl: string | null;
  homepage: string | null;
  twitter: string | null;
  telegram: string | null;
  categories: string[];
  genesisDate: string | null;
  marketCapRank: number | null;
  priceUsd: number;
  change24hPct: number;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  high24hUsd: number | null;
  low24hUsd: number | null;
  athUsd: number | null;
  atlUsd: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  solanaMint: string | null;
  chain: string | null;
  contractAddress: string | null;
  updatedAt: number;
};

export type CoinChartPoint = {
  timestamp: number;
  priceUsd: number;
};

type GeckoCoin = {
  id: string;
  symbol?: string;
  name?: string;
  description?: { en?: string };
  image?: { large?: string; small?: string };
  links?: {
    homepage?: string[];
    twitter_screen_name?: string;
    telegram_channel_identifier?: string;
  };
  categories?: string[];
  genesis_date?: string | null;
  market_cap_rank?: number | null;
  market_data?: {
    current_price?: { usd?: number };
    price_change_percentage_24h?: number | null;
    market_cap?: { usd?: number };
    total_volume?: { usd?: number };
    high_24h?: { usd?: number };
    low_24h?: { usd?: number };
    ath?: { usd?: number };
    atl?: { usd?: number };
    circulating_supply?: number | null;
    total_supply?: number | null;
  };
  platforms?: Record<string, string | null | undefined>;
};

type CacheBox = { at: number; profile: CoinProfile };
type ChartCacheBox = { at: number; points: CoinChartPoint[]; days: number };
const TTL_MS = 60_000;
const cache = new Map<string, CacheBox>();
const chartCache = new Map<string, ChartCacheBox>();

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function geckoBaseAndHeaders(apiKey: string | undefined): { base: string; headers: Record<string, string> } {
  const key = apiKey?.trim() ?? "";
  if (!key) return { base: "https://api.coingecko.com/api/v3", headers: {} };
  const pro = process.env.COINGECKO_API_PLAN?.trim().toLowerCase() === "pro";
  if (pro) {
    return { base: "https://pro-api.coingecko.com/api/v3", headers: { "x-cg-pro-api-key": key } };
  }
  return { base: "https://api.coingecko.com/api/v3", headers: { "x-cg-demo-api-key": key } };
}

function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function toProfile(coin: GeckoCoin, identity?: { chain?: string | null; contract?: string | null }): CoinProfile {
  const md = coin.market_data;
  const homepage = coin.links?.homepage?.find((url) => typeof url === "string" && url.startsWith("http")) ?? null;
  const twitterHandle = coin.links?.twitter_screen_name?.trim();
  const telegramId = coin.links?.telegram_channel_identifier?.trim();
  const solanaMint = coin.platforms?.solana?.trim() || null;
  const chain = identity?.chain ? normalizeChain(identity.chain) : solanaMint ? "solana" : null;
  const contractAddress =
    (identity?.contract && identity.contract.trim()) ||
    (chain ? coin.platforms?.[coingeckoPlatformId(chain) || chain]?.trim() : null) ||
    solanaMint;
  const rawDescription = coin.description?.en?.trim() || "";
  const description = rawDescription
    ? stripHtml(rawDescription).slice(0, 2400)
    : `${coin.name || coin.symbol || "This asset"} does not have a public description in the market feed yet.`;

  return {
    id: coin.id,
    symbol: (coin.symbol || "").toUpperCase(),
    name: coin.name?.trim() || (coin.symbol || "").toUpperCase(),
    description,
    imageUrl: coin.image?.large || coin.image?.small || null,
    homepage,
    twitter: twitterHandle ? `https://twitter.com/${twitterHandle}` : null,
    telegram: telegramId ? `https://t.me/${telegramId}` : null,
    categories: (coin.categories || []).filter(Boolean).slice(0, 8),
    genesisDate: coin.genesis_date || null,
    marketCapRank: coin.market_cap_rank ?? null,
    priceUsd: num(md?.current_price?.usd) ?? 0,
    change24hPct: num(md?.price_change_percentage_24h) ?? 0,
    marketCapUsd: num(md?.market_cap?.usd),
    volume24hUsd: num(md?.total_volume?.usd),
    high24hUsd: num(md?.high_24h?.usd),
    low24hUsd: num(md?.low_24h?.usd),
    athUsd: num(md?.ath?.usd),
    atlUsd: num(md?.atl?.usd),
    circulatingSupply: num(md?.circulating_supply),
    totalSupply: num(md?.total_supply),
    solanaMint,
    chain,
    contractAddress: contractAddress || null,
    updatedAt: Date.now(),
  };
}

export function clearCoinProfileCache(): void {
  cache.clear();
  chartCache.clear();
}

async function fetchCoinById(id: string, apiKey: string | undefined): Promise<CoinProfile> {
  const cacheKey = `id:${id}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.profile;

  const { base, headers } = geckoBaseAndHeaders(apiKey);
  const url =
    `${base}/coins/${encodeURIComponent(id)}` +
    "?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false";
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Coin profile ${response.status}`);
  const coin = (await response.json()) as GeckoCoin;
  if (!coin?.id) throw new Error("Coin profile missing id");
  if (coin.id !== id) throw new Error("Coin profile identity mismatch");
  const profile = toProfile(coin);
  cache.set(cacheKey, { at: Date.now(), profile });
  return profile;
}

async function fetchCoinByContract(
  chain: string,
  contract: string,
  apiKey: string | undefined,
): Promise<CoinProfile> {
  const normalizedChain = normalizeChain(chain);
  const normalizedContract = normalizeAddress(normalizedChain, contract);
  const platform = coingeckoPlatformId(normalizedChain);
  if (!platform || !normalizedContract) throw new Error("Missing coin contract identity");
  const cacheKey = `contract:${tokenIdentityKey(normalizedChain, normalizedContract)}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.profile;

  const { base, headers } = geckoBaseAndHeaders(apiKey);
  const url =
    `${base}/coins/${encodeURIComponent(platform)}/contract/${encodeURIComponent(contract.trim())}` +
    "?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false";
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Coin contract ${response.status}`);
  const coin = (await response.json()) as GeckoCoin;
  if (!coin?.id) throw new Error("Coin contract missing id");
  if (!coinGeckoContractMatches(normalizedChain, contract, coin.platforms)) {
    throw new Error("Coin contract identity mismatch");
  }
  const profile = toProfile(coin, { chain: normalizedChain, contract: contract.trim() });
  if (!coinProfileMatchesRequest(profile, { chain: normalizedChain, contract })) {
    throw new Error("Coin contract identity mismatch");
  }
  cache.set(cacheKey, { at: Date.now(), profile });
  cache.set(`id:${profile.id}`, { at: Date.now(), profile });
  return profile;
}

const CHART_DAYS: Record<string, number> = {
  "1m": 1,
  "5m": 1,
  "15m": 1,
  "1h": 1,
  "4h": 7,
  "1D": 30,
  "1W": 90,
};

export async function loadCoinChart(
  id: string,
  range: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ points: CoinChartPoint[]; days: number }> {
  const days = CHART_DAYS[range] ?? 1;
  const cacheKey = `chart:id:${id}:${days}`;
  const cached = chartCache.get(cacheKey);
  if (cached && Date.now() - cached.at < TTL_MS) {
    return { points: cached.points, days: cached.days };
  }

  const { base, headers } = geckoBaseAndHeaders(env.COINGECKO_API_KEY);
  const url = `${base}/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=${days}`;
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Coin chart ${response.status}`);
  const json = (await response.json()) as { prices?: Array<[number, number]> };
  const points = (json.prices ?? [])
    .map(([timestamp, priceUsd]) => ({ timestamp, priceUsd }))
    .filter((point) => Number.isFinite(point.timestamp) && Number.isFinite(point.priceUsd) && point.priceUsd > 0);

  chartCache.set(cacheKey, { at: Date.now(), points, days });
  return { points, days };
}

export async function loadCoinProfile(
  query: { id?: string; q?: string; chain?: string; contract?: string },
  env: NodeJS.ProcessEnv = process.env,
): Promise<CoinProfile> {
  const apiKey = env.COINGECKO_API_KEY;
  const contract = query.contract?.trim();
  const chain = query.chain?.trim();
  if (contract) {
    if (!chain) throw new Error("Contract lookup requires chain");
    return fetchCoinByContract(chain, contract, apiKey);
  }
  const directId = query.id?.trim();
  if (directId) {
    return fetchCoinById(directId, apiKey);
  }
  // Ticker-only queries are refused. Duplicate symbols such as SYN are different assets.
  throw new Error("Verified data unavailable");
}
