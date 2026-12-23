/**
 * Intelligent multi-provider selection for Titan AI chain reads.
 * Solana primary: Helius when enabled and keyed (currently disabled for now); otherwise Alchemy Solana fallback.
 * EVM / UTXO: Alchemy Token + Transfers APIs.
 * Optimism excluded. Never signs or executes trades.
 */
import { heliusConfigured } from "../helius/client.js";
import {
  alchemyNetworkConfigured,
  alchemySolanaConfigured,
  assertNotOptimism,
  multichainStatus,
} from "./client.js";
import {
  getNetworkDef,
  isAlchemyNetworkId,
  type AlchemyFamily,
  type AlchemyNetworkId,
} from "./networks.js";

export type ChainProviderId = "helius" | "alchemy" | "birdeye" | "dexscreener" | "none";

export type ProviderPlan = {
  network: AlchemyNetworkId | "solana-primary";
  family: AlchemyFamily | "solana";
  primary: ChainProviderId;
  secondary: ChainProviderId | null;
  marketData: ChainProviderId | null;
  marketCrossCheck: ChainProviderId | null;
  realtime: "alchemy_address_activity" | "helius_whale" | "none";
  capabilities: {
    tokenBalances: boolean;
    tokenMetadata: boolean;
    transfers: boolean;
    walletMonitoring: boolean;
  };
  reason: string;
  optimism: "excluded";
  liveTrading: false;
};

function birdeyeKeyed(env: Record<string, string | undefined>): boolean {
  const key = env.BIRDEYE_API_KEY || env.VITE_BIRDEYE_API_KEY;
  return typeof key === "string" && key.trim().length > 8;
}

export function selectChainProvider(input: {
  network?: string | null;
  addressHint?: string | null;
  env?: Record<string, string | undefined>;
}): ProviderPlan {
  const env = input.env || process.env;
  const raw = (input.network || "").trim().toLowerCase();
  if (raw && /optimism|op-mainnet/.test(raw)) {
    try {
      assertNotOptimism(raw);
    } catch {
      /* mapped below */
    }
    return {
      network: "eth-mainnet",
      family: "evm",
      primary: "none",
      secondary: null,
      marketData: null,
      marketCrossCheck: null,
      realtime: "none",
      capabilities: {
        tokenBalances: false,
        tokenMetadata: false,
        transfers: false,
        walletMonitoring: false,
      },
      reason: "Optimism is excluded from SyNexus Alchemy routing.",
      optimism: "excluded",
      liveTrading: false,
    };
  }

  const hint = (input.addressHint || "").trim();
  let network: AlchemyNetworkId =
    raw && isAlchemyNetworkId(raw) ? raw : hint.startsWith("0x") ? "eth-mainnet" : "solana-mainnet";

  if (!raw && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(hint) && !hint.startsWith("0x")) {
    network = "solana-mainnet";
  }

  const def = getNetworkDef(network);

  if (def.family === "solana" || network === "solana-mainnet") {
    const helius = heliusConfigured(env);
    const alchemySol = alchemySolanaConfigured(env);
    return {
      network: "solana-primary",
      family: "solana",
      primary: helius ? "helius" : alchemySol ? "alchemy" : "none",
      secondary: helius && alchemySol ? "alchemy" : null,
      marketData: birdeyeKeyed(env) ? "birdeye" : "dexscreener",
      marketCrossCheck: "dexscreener",
      realtime: helius ? "helius_whale" : "none",
      capabilities: {
        tokenBalances: helius || alchemySol,
        tokenMetadata: helius || Boolean(birdeyeKeyed(env)),
        transfers: helius,
        walletMonitoring: helius,
      },
      reason: helius
        ? "Solana primary via Helius; Alchemy Solana is secondary only; Birdeye overlays when keyed; DexScreener always cross-checks public market tape."
        : alchemySol
          ? "Helius missing — Alchemy Solana secondary probe only (limited); DexScreener for public market tape."
          : "No Solana RPC provider configured; DexScreener still available for public market tape.",
      optimism: "excluded",
      liveTrading: false,
    };
  }

  if (def.family === "utxo") {
    const ok = alchemyNetworkConfigured(env, network);
    return {
      network,
      family: "utxo",
      primary: ok ? "alchemy" : "none",
      secondary: null,
      marketCrossCheck: null,
      marketData: null,
      realtime: "none",
      capabilities: {
        tokenBalances: false,
        tokenMetadata: false,
        transfers: ok,
        walletMonitoring: false,
      },
      reason: ok
        ? `${def.label} read-only via Alchemy UTXO endpoints.`
        : `${def.envVar} (or ALCHEMY_API_KEY + derived host) not configured.`,
      optimism: "excluded",
      liveTrading: false,
    };
  }

  const ok = alchemyNetworkConfigured(env, network);
  return {
    network,
    family: "evm",
    primary: ok ? "alchemy" : "none",
    secondary: null,
    marketData: "dexscreener",
    marketCrossCheck: "dexscreener",
    realtime: ok ? "alchemy_address_activity" : "none",
    capabilities: {
      tokenBalances: ok && def.capabilities.tokenBalances,
      tokenMetadata: ok && def.capabilities.tokenMetadata,
      transfers: ok && def.capabilities.transfers,
      walletMonitoring: ok,
    },
    reason: ok
      ? `${def.label} Token API + Transfers via Alchemy (cache, rate limit, endpoint failover); DexScreener for public market tape.`
      : `Alchemy not configured for ${def.label}; DexScreener still available for public market tape.`,
    optimism: "excluded",
    liveTrading: false,
  };
}

export function providerRoutingSnapshot(env: Record<string, string | undefined> = process.env) {
  return {
    at: new Date().toISOString(),
    multichain: multichainStatus(env),
    solana: selectChainProvider({ network: "solana-mainnet", env }),
    ethereum: selectChainProvider({ network: "eth-mainnet", env }),
    base: selectChainProvider({ network: "base-mainnet", env }),
    note: "Provider selection is advisory for Titan/Hera/Alexis/SynScan. Keys stay server-side except existing VITE_BIRDEYE market overlays.",
    liveTrading: false as const,
  };
}
