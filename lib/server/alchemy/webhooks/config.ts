/**
 * Alchemy Address Activity webhook configuration (server-only).
 * Signing keys and Notify auth tokens never leave the server.
 */
import type { AlchemyNetworkId } from "../networks.js";

export type WebhookNetworkSupport = {
  network: AlchemyNetworkId;
  addressActivitySupported: boolean;
  envWebhookId: string;
  note: string;
};

/**
 * Networks where Alchemy Address Activity webhooks are used by Titan.
 * Solana stays on Helius whale webhooks. UTXO chains are not Address Activity.
 * Optimism remains excluded.
 */
export const ADDRESS_ACTIVITY_NETWORKS: readonly WebhookNetworkSupport[] = [
  {
    network: "eth-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET",
    note: "Ethereum Mainnet Address Activity",
  },
  {
    network: "base-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET",
    note: "Base Mainnet Address Activity",
  },
  {
    network: "polygon-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_POLYGON_MAINNET",
    note: "Polygon Mainnet Address Activity",
  },
  {
    network: "arbitrum-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_ARBITRUM_MAINNET",
    note: "Arbitrum One Address Activity",
  },
  {
    network: "avalanche-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_AVALANCHE_MAINNET",
    note: "Avalanche C-Chain Address Activity",
  },
  {
    network: "bnb-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET",
    note: "BNB Smart Chain Address Activity",
  },
  {
    network: "eth-sepolia",
    addressActivitySupported: false,
    envWebhookId: "",
    note: "Testnet Address Activity not installed — disabled",
  },
  {
    network: "base-sepolia",
    addressActivitySupported: false,
    envWebhookId: "",
    note: "Testnet Address Activity not installed — disabled",
  },
  {
    network: "solana-mainnet",
    addressActivitySupported: true,
    envWebhookId: "ALCHEMY_ADDRESS_WEBHOOK_ID_SOLANA_MAINNET",
    note: "Solana Mainnet — Alchemy webhook when ID+signing key set; Helius is disabled for now, Alchemy/Flux/public RPC carry Solana reads",
  },
  {
    network: "bitcoin-mainnet",
    addressActivitySupported: false,
    envWebhookId: "",
    note: "UTXO — Address Activity Notify API not applicable",
  },
  {
    network: "bitcoin-cash-mainnet",
    addressActivitySupported: false,
    envWebhookId: "",
    note: "UTXO — Address Activity Notify API not applicable",
  },
] as const;

export const ALCHEMY_WEBHOOK_PUBLIC_PATH = "/api/alchemy/webhook";
export const ALCHEMY_WATCHLIST_PUBLIC_PATH = "/api/alchemy/watchlist";

/** Canonical production HTTPS URL for the Alchemy dashboard webhook field. */
export function alchemyWebhookHttpsUrl(env: Record<string, string | undefined> = process.env): string {
  const origin =
    (env.SYNEXUS_PUBLIC_ORIGIN || env.APP_ORIGIN || env.VITE_APP_ORIGIN || "https://www.synexus.pro")
      .trim()
      .replace(/\/$/, "");
  return `${origin}${ALCHEMY_WEBHOOK_PUBLIC_PATH}`;
}

export function alchemyNotifyAuthToken(env: Record<string, string | undefined>): string {
  // Canonical name + owner alias from Alchemy dashboard copy (ALCHEMY_AUTH_TOKEN)
  return (env.ALCHEMY_NOTIFY_AUTH_TOKEN || env.ALCHEMY_AUTH_TOKEN || "").trim();
}

/** Owner-friendly aliases → canonical per-network signing key env names. */
const SIGNING_KEY_ALIASES: Partial<Record<AlchemyNetworkId, readonly string[]>> = {
  "eth-mainnet": ["ALCHEMY_ETH_SIGNING_KEY"],
  "bnb-mainnet": ["ALCHEMY_BNB_SIGNING_KEY"],
  "solana-mainnet": ["ALCHEMY_SOL_SIGNING_KEY"],
};

/**
 * Signing key for HMAC verification.
 * Prefer network-specific key when present; else shared ALCHEMY_WEBHOOK_SIGNING_KEY.
 * Accepts owner aliases (ALCHEMY_ETH_SIGNING_KEY / ALCHEMY_SOL_SIGNING_KEY / ALCHEMY_BNB_SIGNING_KEY).
 */
export function alchemyWebhookSigningKey(
  env: Record<string, string | undefined>,
  network?: AlchemyNetworkId | null,
): string {
  if (network) {
    const canonical = `ALCHEMY_WEBHOOK_SIGNING_KEY_${network.replace(/-/g, "_").toUpperCase()}`;
    const specific = env[canonical];
    if (typeof specific === "string" && specific.trim()) return specific.trim();
    for (const alias of SIGNING_KEY_ALIASES[network] || []) {
      const v = env[alias];
      if (typeof v === "string" && v.trim()) return v.trim();
    }
  }
  return (env.ALCHEMY_WEBHOOK_SIGNING_KEY || "").trim();
}

export function alchemyWebhookIdForNetwork(
  env: Record<string, string | undefined>,
  network: AlchemyNetworkId,
): string | null {
  const row = ADDRESS_ACTIVITY_NETWORKS.find((n) => n.network === network);
  if (!row?.addressActivitySupported || !row.envWebhookId) return null;
  const id = env[row.envWebhookId];
  return typeof id === "string" && id.trim() ? id.trim() : null;
}

export function listConfiguredAddressWebhooks(env: Record<string, string | undefined>): Array<{
  network: AlchemyNetworkId;
  webhookId: string | null;
  supported: boolean;
  note: string;
}> {
  return ADDRESS_ACTIVITY_NETWORKS.map((n) => ({
    network: n.network,
    supported: n.addressActivitySupported,
    note: n.note,
    webhookId: n.addressActivitySupported ? alchemyWebhookIdForNetwork(env, n.network) : null,
  }));
}

/** Only webhooks the owner has actually installed (non-empty webhook id env). */
export function listInstalledAddressWebhooks(env: Record<string, string | undefined>): Array<{
  network: AlchemyNetworkId;
  webhookId: string;
  note: string;
}> {
  return listConfiguredAddressWebhooks(env).flatMap((row) =>
    row.supported && row.webhookId
      ? [{ network: row.network, webhookId: row.webhookId, note: row.note }]
      : [],
  );
}

/**
 * Active shared webhooks for auto-registration (owner-approved).
 * Other EVM RPC networks stay available for intelligence; defer extra webhooks.
 */
export const PRODUCTION_ADDRESS_ACTIVITY_NETWORKS = [
  "eth-mainnet",
  "bnb-mainnet",
  "solana-mainnet",
] as const;

/** Env var names for installed shared webhooks only (no testnet slots). */
export const ALCHEMY_WEBHOOK_ENV_VARS = [
  "ALCHEMY_NOTIFY_AUTH_TOKEN",
  "ALCHEMY_AUTH_TOKEN",
  "ALCHEMY_WEBHOOK_SIGNING_KEY",
  "ALCHEMY_WEBHOOK_SIGNING_KEY_ETH_MAINNET",
  "ALCHEMY_ETH_SIGNING_KEY",
  "ALCHEMY_WEBHOOK_SIGNING_KEY_BNB_MAINNET",
  "ALCHEMY_BNB_SIGNING_KEY",
  "ALCHEMY_WEBHOOK_SIGNING_KEY_SOLANA_MAINNET",
  "ALCHEMY_SOL_SIGNING_KEY",
  "ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET",
  "ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET",
  "ALCHEMY_ADDRESS_WEBHOOK_ID_SOLANA_MAINNET",
  "SYNEXUS_PUBLIC_ORIGIN",
] as const;

export function signingKeyEnvNameForNetwork(network: AlchemyNetworkId): string {
  return `ALCHEMY_WEBHOOK_SIGNING_KEY_${network.replace(/-/g, "_").toUpperCase()}`;
}
