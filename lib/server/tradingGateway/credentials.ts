/**
 * Platform-level API credential presence for the Trading Gateway.
 * Values never leave the server — only boolean presence is reported.
 */
import type { GatewaySecretPresence } from "./types.js";

const PLATFORM_KEYS: Array<{ key: string; purpose: string }> = [
  { key: "JUPITER_FEE_ACCOUNT", purpose: "Optional Solana platform fee account for Jupiter routes" },
  { key: "HELIUS_API_KEY", purpose: "Primary Solana RPC / enhanced APIs" },
  { key: "ALCHEMY_API_KEY", purpose: "Alchemy app key for multi-chain read-only intelligence" },
  { key: "ALCHEMY_ETH_RPC_URL", purpose: "Ethereum Mainnet Alchemy RPC" },
  { key: "ALCHEMY_BASE_RPC_URL", purpose: "Base Mainnet Alchemy RPC" },
  { key: "ALCHEMY_SOLANA_RPC_URL", purpose: "Alchemy Solana RPC (fallback; Helius disabled for now)" },
  { key: "ALCHEMY_POLYGON_RPC_URL", purpose: "Polygon Mainnet Alchemy RPC" },
  { key: "ALCHEMY_BNB_RPC_URL", purpose: "BNB Smart Chain Alchemy RPC" },
  { key: "ALCHEMY_AVALANCHE_RPC_URL", purpose: "Avalanche C-Chain Alchemy RPC" },
  { key: "ALCHEMY_BITCOIN_RPC_URL", purpose: "Bitcoin Mainnet Alchemy RPC (UTXO adapter)" },
  { key: "ALCHEMY_BITCOIN_CASH_RPC_URL", purpose: "Bitcoin Cash Mainnet Alchemy RPC (UTXO adapter)" },
  { key: "ALCHEMY_ARBITRUM_RPC_URL", purpose: "Arbitrum One Alchemy RPC" },
  { key: "ALCHEMY_ETH_SEPOLIA_RPC_URL", purpose: "Ethereum Sepolia testnet (isolated from mainnet)" },
  { key: "ALCHEMY_BASE_SEPOLIA_RPC_URL", purpose: "Base Sepolia testnet (isolated from mainnet)" },
  { key: "COINBASE_CLIENT_ID", purpose: "Coinbase OAuth client id (no trading without owner arm)" },
  { key: "COINBASE_CLIENT_SECRET", purpose: "Coinbase OAuth client secret (server-only)" },
  { key: "KRAKEN_API_KEY", purpose: "Kraken API key when OAuth unavailable — member keys never stored here" },
  { key: "KRAKEN_API_SECRET", purpose: "Kraken API secret (server-only platform ops)" },
  { key: "TRADE_QUOTE_HMAC_SECRET", purpose: "Signs membership-aware trade quotes" },
  { key: "ALEXIS_LIVE_TRADING_ENABLED", purpose: "Hard gate for live automated Alexis fills" },
  { key: "TITAN_GATEWAY_LIVE_ENABLED", purpose: "Hard gate for live gateway execution across venues" },
];

export function listGatewaySecretPresence(
  env: Record<string, string | undefined> = process.env,
): GatewaySecretPresence[] {
  return PLATFORM_KEYS.map(({ key, purpose }) => ({
    key,
    present: Boolean(String(env[key] || "").trim()),
    purpose,
  }));
}

/**
 * Raw env request bit. Olympus hard lockdown still forbids live fills —
 * prefer gatewayLiveExecutionPermitted() for execution paths.
 */
export function gatewayLiveEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.TITAN_GATEWAY_LIVE_ENABLED || "").trim().toLowerCase() === "true";
}

/** Always false while Olympus ALEXIS_LIVE_EXECUTION_HARD_OFF is true. */
export function gatewayLiveExecutionPermitted(
  _env: Record<string, string | undefined> = process.env,
): boolean {
  // Keep in sync with lib/server/alexis/liveLockdown.ts — do not import circularly.
  const HARD_OFF = true;
  if (HARD_OFF) return false;
  return gatewayLiveEnabled(_env);
}

export function gatewayLiveBlockedReason(
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (gatewayLiveExecutionPermitted(env)) return null;
  return "Olympus lockdown: live Titan AI Trading Gateway execution is forbidden. Simulated/paper trading remains available. Env TITAN_GATEWAY_LIVE_ENABLED cannot arm real fills on this track.";
}
