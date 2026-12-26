/**
 * Token identity is chain + contract/mint. Tickers and display names are not unique.
 * Provider payloads must prove they belong to the requested address before any field is used.
 */

export const VERIFIED_DATA_UNAVAILABLE = "Verified data unavailable";

const SOLANA_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;

const COINGECKO_PLATFORM: Record<string, string> = {
  solana: "solana",
  ethereum: "ethereum",
  eth: "ethereum",
  base: "base",
  bsc: "binance-smart-chain",
  "binance-smart-chain": "binance-smart-chain",
  polygon: "polygon-pos",
  "polygon-pos": "polygon-pos",
  arbitrum: "arbitrum-one",
  "arbitrum-one": "arbitrum-one",
  optimism: "optimistic-ethereum",
  "optimistic-ethereum": "optimistic-ethereum",
  avalanche: "avalanche",
  fantom: "fantom",
};

export type TokenIdentity = {
  chain: string;
  address: string;
};

export function normalizeChain(chain: string | null | undefined): string {
  return (chain || "").trim().toLowerCase();
}

export function isEvmAddress(value: string | null | undefined): boolean {
  return EVM_ADDRESS.test((value || "").trim());
}

export function isSolanaAddress(value: string | null | undefined): boolean {
  return SOLANA_ADDRESS.test((value || "").trim());
}

/** EVM addresses compare case-insensitively. Solana mints keep their exact base58 form. */
export function normalizeAddress(chain: string | null | undefined, address: string | null | undefined): string {
  const value = (address || "").trim();
  if (!value) return "";
  if (isEvmAddress(value) || normalizeChain(chain) !== "solana") {
    return isEvmAddress(value) ? value.toLowerCase() : value;
  }
  return value;
}

export function addressesMatch(
  chain: string | null | undefined,
  left: string | null | undefined,
  right: string | null | undefined,
): boolean {
  const a = normalizeAddress(chain, left);
  const b = normalizeAddress(chain, right);
  return Boolean(a) && a === b;
}

export function tokenIdentityKey(chain: string | null | undefined, address: string | null | undefined): string {
  const normalizedChain = normalizeChain(chain) || "unknown";
  const normalizedAddress = normalizeAddress(normalizedChain, address);
  return `${normalizedChain}:${normalizedAddress}`;
}

export function coingeckoPlatformId(chain: string | null | undefined): string | null {
  const key = normalizeChain(chain);
  return COINGECKO_PLATFORM[key] ?? (key || null);
}

export function platformAddress(
  platforms: Record<string, string | null | undefined> | null | undefined,
  chain: string | null | undefined,
): string | null {
  if (!platforms) return null;
  const platform = coingeckoPlatformId(chain);
  if (platform && platforms[platform]?.trim()) return platforms[platform]!.trim();
  if (chain && platforms[normalizeChain(chain)]?.trim()) return platforms[normalizeChain(chain)]!.trim();
  return null;
}

export function coinGeckoContractMatches(
  chain: string | null | undefined,
  requestedAddress: string | null | undefined,
  platforms: Record<string, string | null | undefined> | null | undefined,
): boolean {
  const listed = platformAddress(platforms, chain);
  if (listed) return addressesMatch(chain, listed, requestedAddress);
  const requested = normalizeAddress(chain, requestedAddress);
  if (!requested || !platforms) return false;
  return Object.values(platforms).some((value) => addressesMatch(chain, value, requestedAddress));
}

export function providerPairMatchesToken(
  requested: TokenIdentity,
  pair: {
    chainId?: string | null;
    baseToken?: { address?: string | null } | null;
    quoteToken?: { address?: string | null } | null;
  },
  role: "base" | "either" = "base",
): boolean {
  const chain = normalizeChain(pair.chainId);
  if (chain && requested.chain && chain !== normalizeChain(requested.chain)) return false;
  const baseHit = addressesMatch(requested.chain, pair.baseToken?.address, requested.address);
  if (role === "base") return baseHit;
  return baseHit || addressesMatch(requested.chain, pair.quoteToken?.address, requested.address);
}

export function geckoPoolMatchesMint(
  mint: string,
  pool: { relationships?: { base_token?: { data?: { id?: string | null } | null } | null } | null },
): boolean {
  const rawId = pool.relationships?.base_token?.data?.id ?? "";
  const poolMint = rawId.includes("_") ? rawId.slice(rawId.indexOf("_") + 1) : rawId;
  return addressesMatch("solana", poolMint, mint);
}

export type CoinProfileIdentity = {
  id?: string | null;
  symbol?: string | null;
  name?: string | null;
  solanaMint?: string | null;
  chain?: string | null;
  contractAddress?: string | null;
};

/**
 * A CoinGecko profile may enrich a token only when the requested identity is proven.
 * Ticker equality is never enough.
 */
export function coinProfileMatchesRequest(
  profile: CoinProfileIdentity | null | undefined,
  request: { id?: string | null; chain?: string | null; contract?: string | null },
): boolean {
  if (!profile?.id) return false;
  const contract = (request.contract || "").trim();
  const chain = normalizeChain(request.chain);
  if (contract) {
    if (chain === "solana" || isSolanaAddress(contract)) {
      return addressesMatch("solana", profile.solanaMint || profile.contractAddress, contract);
    }
    return addressesMatch(chain, profile.contractAddress, contract);
  }
  const id = (request.id || "").trim();
  return Boolean(id) && profile.id === id;
}

export function unverifiedTokenMetadata<T extends Record<string, unknown>>(token: T): T {
  return {
    ...token,
    description: VERIFIED_DATA_UNAVAILABLE,
    homepageUrl: undefined,
    twitterUrl: undefined,
    telegramUrl: undefined,
    categories: undefined,
    genesisDate: undefined,
    marketCapRank: undefined,
    coingeckoId: undefined,
  };
}
