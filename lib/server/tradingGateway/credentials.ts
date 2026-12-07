/**
 * Platform-level API credential presence for the Trading Gateway.
 * Values never leave the server — only boolean presence is reported.
 */
import type { GatewaySecretPresence } from "./types.js";

const PLATFORM_KEYS: Array<{ key: string; purpose: string }> = [
  { key: "JUPITER_FEE_ACCOUNT", purpose: "Optional Solana platform fee account for Jupiter routes" },
  { key: "HELIUS_API_KEY", purpose: "Solana RPC / enhanced APIs" },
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

export function gatewayLiveEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.TITAN_GATEWAY_LIVE_ENABLED || "").trim().toLowerCase() === "true";
}

export function gatewayLiveBlockedReason(
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (gatewayLiveEnabled(env)) return null;
  return "Live Titan AI Trading Gateway execution stays off until wallet permissions, SyNScan, venue health, and owner arming are verified. Simulated trading remains available.";
}
