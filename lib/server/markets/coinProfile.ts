/**
 * Coin profile for Pulse detail pages — CoinGecko description + market context.
 * Key stays on the server when COINGECKO_API_KEY is set.
 */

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

function toProfile(coin: GeckoCoin): CoinProfile {
  const md = coin.market_data;
  const homepage = coin.links?.homepage?.find((url) => typeof url === "string" && url.startsWith("http")) ?? null;
  const twitterHandle = coin.links?.twitter_screen_name?.trim();
  const telegramId = coin.links?.telegram_channel_identifier?.trim();
  const solanaMint = coin.platforms?.solana?.trim() || null;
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
    updatedAt: Date.now(),
  };
}

async function fetchCoinById(id: string, apiKey: string | undefined): Promise<CoinProfile> {
  const cached = cache.get(id);
  if (cached && Date.now() - cached.at < TTL_MS) return cached.profile;

  const { base, headers } = geckoBaseAndHeaders(apiKey);
  const url =
    `${base}/coins/${encodeURIComponent(id)}` +
    "?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false&sparkline=false";
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
  if (!response.ok) throw new Error(`Coin profile ${response.status}`);
  const coin = (await response.json()) as GeckoCoin;
  if (!coin?.id) throw new Error("Coin profile missing id");
  const profile = toProfile(coin);
  cache.set(id, { at: Date.now(), profile });
  return profile;
}

async function resolveIdBySymbol(symbol: string, apiKey: string | undefined): Promise<string | null> {
  const { base, headers } = geckoBaseAndHeaders(apiKey);
  const response = await fetch(
    `${base}/search?query=${encodeURIComponent(symbol)}`,
    { headers, signal: AbortSignal.timeout(10_000) },
  );
  if (!response.ok) return null;
  const json = (await response.json()) as { coins?: Array<{ id?: string; symbol?: string; market_cap_rank?: number | null }> };
  const coins = Array.isArray(json.coins) ? json.coins : [];
  const upper = symbol.toUpperCase();
  const exact = coins
    .filter((coin) => (coin.symbol || "").toUpperCase() === upper && coin.id)
    .sort((a, b) => (a.market_cap_rank ?? 9999) - (b.market_cap_rank ?? 9999));
  return exact[0]?.id ?? coins[0]?.id ?? null;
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
  const cacheKey = `${id}:${days}`;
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
  query: { id?: string; q?: string },
  env: NodeJS.ProcessEnv = process.env,
): Promise<CoinProfile> {
  const apiKey = env.COINGECKO_API_KEY;
  const directId = query.id?.trim();
  if (directId) {
    try {
      return await fetchCoinById(directId, apiKey);
    } catch {
      /* fall through to symbol search when id looks like a ticker */
    }
  }
  const symbol = (query.q || query.id || "").trim();
  if (!symbol) throw new Error("Missing coin id");
  const resolved = await resolveIdBySymbol(symbol, apiKey);
  if (!resolved) throw new Error("Coin not found");
  return fetchCoinById(resolved, apiKey);
}
