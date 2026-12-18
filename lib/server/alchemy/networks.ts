/**
 * Alchemy network registry for Titan AI.
 * Optimism is intentionally excluded.
 * Solana primary intelligence remains Helius; Alchemy Solana is secondary.
 */

export type AlchemyFamily = "evm" | "solana" | "utxo";
export type AlchemyLane = "mainnet" | "testnet";

export type AlchemyNetworkId =
  | "eth-mainnet"
  | "base-mainnet"
  | "solana-mainnet"
  | "polygon-mainnet"
  | "bnb-mainnet"
  | "avalanche-mainnet"
  | "bitcoin-mainnet"
  | "bitcoin-cash-mainnet"
  | "arbitrum-mainnet"
  | "eth-sepolia"
  | "base-sepolia";

export type AlchemyEnvVar =
  | "ALCHEMY_ETH_RPC_URL"
  | "ALCHEMY_BASE_RPC_URL"
  | "ALCHEMY_SOLANA_RPC_URL"
  | "ALCHEMY_POLYGON_RPC_URL"
  | "ALCHEMY_BNB_RPC_URL"
  | "ALCHEMY_AVALANCHE_RPC_URL"
  | "ALCHEMY_BITCOIN_RPC_URL"
  | "ALCHEMY_BITCOIN_CASH_RPC_URL"
  | "ALCHEMY_ARBITRUM_RPC_URL"
  | "ALCHEMY_ETH_SEPOLIA_RPC_URL"
  | "ALCHEMY_BASE_SEPOLIA_RPC_URL";

export type NetworkCapabilities = {
  nativeBalance: boolean;
  tokenBalances: boolean;
  transfers: boolean;
  tokenMetadata: boolean;
  nfts: boolean;
  securityAssist: boolean;
  probeMethod: "eth_blockNumber" | "getSlot" | "getblockcount";
};

export type AlchemyNetworkDef = {
  id: AlchemyNetworkId;
  label: string;
  family: AlchemyFamily;
  lane: AlchemyLane;
  envVar: AlchemyEnvVar;
  /** Host used only when env URL missing and ALCHEMY_API_KEY is set (EVM only). */
  derivedHost?: string;
  capabilities: NetworkCapabilities;
  /** Solana: Alchemy is never preferred over Helius. */
  priorityNote?: string;
};

const EVM_CAPS: NetworkCapabilities = {
  nativeBalance: true,
  tokenBalances: true,
  transfers: true,
  tokenMetadata: true,
  nfts: true,
  securityAssist: true,
  probeMethod: "eth_blockNumber",
};

const UTXO_CAPS: NetworkCapabilities = {
  nativeBalance: true,
  tokenBalances: false,
  transfers: true,
  tokenMetadata: false,
  nfts: false,
  securityAssist: false,
  probeMethod: "getblockcount",
};

export const ALCHEMY_NETWORKS: readonly AlchemyNetworkDef[] = [
  {
    id: "eth-mainnet",
    label: "Ethereum Mainnet",
    family: "evm",
    lane: "mainnet",
    envVar: "ALCHEMY_ETH_RPC_URL",
    derivedHost: "eth-mainnet.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "base-mainnet",
    label: "Base Mainnet",
    family: "evm",
    lane: "mainnet",
    envVar: "ALCHEMY_BASE_RPC_URL",
    derivedHost: "base-mainnet.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "polygon-mainnet",
    label: "Polygon Mainnet",
    family: "evm",
    lane: "mainnet",
    envVar: "ALCHEMY_POLYGON_RPC_URL",
    derivedHost: "polygon-mainnet.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "bnb-mainnet",
    label: "BNB Smart Chain",
    family: "evm",
    lane: "mainnet",
    envVar: "ALCHEMY_BNB_RPC_URL",
    derivedHost: "bnb-mainnet.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "avalanche-mainnet",
    label: "Avalanche C-Chain",
    family: "evm",
    lane: "mainnet",
    envVar: "ALCHEMY_AVALANCHE_RPC_URL",
    derivedHost: "avax-mainnet.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "arbitrum-mainnet",
    label: "Arbitrum One",
    family: "evm",
    lane: "mainnet",
    envVar: "ALCHEMY_ARBITRUM_RPC_URL",
    derivedHost: "arb-mainnet.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "solana-mainnet",
    label: "Solana Mainnet (Alchemy secondary)",
    family: "solana",
    lane: "mainnet",
    envVar: "ALCHEMY_SOLANA_RPC_URL",
    capabilities: {
      nativeBalance: false,
      tokenBalances: false,
      transfers: false,
      tokenMetadata: false,
      nfts: false,
      securityAssist: false,
      probeMethod: "getSlot",
    },
    priorityNote: "Helius is disabled for now. Alchemy Solana is the keyed fallback read path.",
  },
  {
    id: "bitcoin-mainnet",
    label: "Bitcoin Mainnet",
    family: "utxo",
    lane: "mainnet",
    envVar: "ALCHEMY_BITCOIN_RPC_URL",
    derivedHost: "bitcoin-mainnet.g.alchemy.com",
    capabilities: UTXO_CAPS,
  },
  {
    id: "bitcoin-cash-mainnet",
    label: "Bitcoin Cash Mainnet",
    family: "utxo",
    lane: "mainnet",
    envVar: "ALCHEMY_BITCOIN_CASH_RPC_URL",
    /** Derived host only used when env URL is a verified BCH endpoint (never bitcoin-mainnet). */
    derivedHost: "bitcoin-cash-mainnet.g.alchemy.com",
    capabilities: {
      ...UTXO_CAPS,
      /** Soft-disabled until a verified BCH provider URL is configured. */
      nativeBalance: false,
      transfers: false,
    },
    priorityNote: "Disabled until ALCHEMY_BITCOIN_CASH_RPC_URL points at a verified Bitcoin Cash endpoint (not bitcoin-mainnet).",
  },
  {
    id: "eth-sepolia",
    label: "Ethereum Sepolia (testnet)",
    family: "evm",
    lane: "testnet",
    envVar: "ALCHEMY_ETH_SEPOLIA_RPC_URL",
    derivedHost: "eth-sepolia.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
  {
    id: "base-sepolia",
    label: "Base Sepolia (testnet)",
    family: "evm",
    lane: "testnet",
    envVar: "ALCHEMY_BASE_SEPOLIA_RPC_URL",
    derivedHost: "base-sepolia.g.alchemy.com",
    capabilities: EVM_CAPS,
  },
] as const;

export const ALCHEMY_NETWORK_IDS = ALCHEMY_NETWORKS.map((n) => n.id);

export function getNetworkDef(id: AlchemyNetworkId): AlchemyNetworkDef {
  const found = ALCHEMY_NETWORKS.find((n) => n.id === id);
  if (!found) throw new Error(`unknown_alchemy_network:${id}`);
  return found;
}

export function isAlchemyNetworkId(value: string): value is AlchemyNetworkId {
  return ALCHEMY_NETWORK_IDS.includes(value as AlchemyNetworkId);
}

export function mainnetNetworks(): AlchemyNetworkDef[] {
  return ALCHEMY_NETWORKS.filter((n) => n.lane === "mainnet");
}

export function testnetNetworks(): AlchemyNetworkDef[] {
  return ALCHEMY_NETWORKS.filter((n) => n.lane === "testnet");
}

/** Detect network from free text. Defaults to eth-mainnet for bare 0x context. */
export function detectNetworkFromText(question: string): AlchemyNetworkId {
  const q = question.toLowerCase();
  if (/\bsepolia\b/.test(q) && /\bbase\b/.test(q)) return "base-sepolia";
  if (/\bsepolia\b/.test(q)) return "eth-sepolia";
  if (/\bbitcoin cash\b|\bbch\b/.test(q)) return "bitcoin-cash-mainnet";
  if (/\bbitcoin\b|\bbtc\b/.test(q)) return "bitcoin-mainnet";
  if (/\barbitrum\b|\barb\b/.test(q)) return "arbitrum-mainnet";
  if (/\bavalanche\b|\bavax\b/.test(q)) return "avalanche-mainnet";
  if (/\bpolygon\b|\bmatic\b/.test(q)) return "polygon-mainnet";
  if (/\bbnb\b|\bbsc\b|\bbinance\b/.test(q)) return "bnb-mainnet";
  if (/\bbase\b/.test(q)) return "base-mainnet";
  if (/\bsolana\b|\bsol\b/.test(q)) return "solana-mainnet";
  return "eth-mainnet";
}
