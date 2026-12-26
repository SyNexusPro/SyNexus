import { buildTokenFromPartial, type Token } from "../data/tokens";

export type CoinProfilePayload = {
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
  chain?: string | null;
  contractAddress?: string | null;
  updatedAt: number;
};

export type EnrichedToken = Token & {
  description?: string;
  homepageUrl?: string;
  twitterUrl?: string;
  telegramUrl?: string;
  categories?: string[];
  assetKind?: "solana" | "market";
  high24hUsd?: number;
  low24hUsd?: number;
  athUsd?: number;
  atlUsd?: number;
  circulatingSupply?: number;
  totalSupply?: number;
  genesisDate?: string;
  marketCapRank?: number;
  coingeckoId?: string;
};

export async function fetchCoinProfile(query: {
  id?: string;
  chain?: string;
  contract?: string;
}): Promise<CoinProfilePayload | null> {
  const params = new URLSearchParams();
  if (query.id) params.set("id", query.id);
  if (query.chain) params.set("chain", query.chain);
  if (query.contract) params.set("contract", query.contract);
  if (![...params.keys()].length) return null;
  try {
    const response = await fetch(`/api/markets/coin?${params.toString()}`, {
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { profile?: CoinProfilePayload };
    return json.profile ?? null;
  } catch {
    return null;
  }
}

export function profileToToken(profile: CoinProfilePayload): EnrichedToken {
  const mint = profile.solanaMint?.trim() || undefined;
  const base = buildTokenFromPartial({
    id: mint || profile.id,
    symbol: profile.symbol,
    name: profile.name,
    priceUsd: profile.priceUsd,
    change24hPct: profile.change24hPct,
    mintAddress: mint,
    logoUrl: profile.imageUrl || undefined,
    marketCapUsd: profile.marketCapUsd ?? undefined,
    volume24hUsd: profile.volume24hUsd ?? undefined,
  });
  return {
    ...base,
    description: profile.description,
    homepageUrl: profile.homepage || undefined,
    twitterUrl: profile.twitter || undefined,
    telegramUrl: profile.telegram || undefined,
    categories: profile.categories,
    assetKind: mint ? "solana" : "market",
    high24hUsd: profile.high24hUsd ?? undefined,
    low24hUsd: profile.low24hUsd ?? undefined,
    athUsd: profile.athUsd ?? undefined,
    atlUsd: profile.atlUsd ?? undefined,
    circulatingSupply: profile.circulatingSupply ?? undefined,
    totalSupply: profile.totalSupply ?? undefined,
    genesisDate: profile.genesisDate || undefined,
    marketCapRank: profile.marketCapRank ?? undefined,
    coingeckoId: profile.id,
  };
}
