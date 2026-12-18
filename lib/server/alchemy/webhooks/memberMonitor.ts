/**
 * Scalable member wallet monitoring: one shared Alchemy Address Activity webhook
 * per network; member connect/disconnect updates that shared address list via Notify API.
 * Never creates a webhook per wallet. Non-custodial: public addresses only.
 * Active auto-register networks: eth-mainnet, bnb-mainnet, solana-mainnet (when webhook IDs set).
 */
import { isEvmAddress } from "../client.js";
import { listInstalledAddressWebhooks, PRODUCTION_ADDRESS_ACTIVITY_NETWORKS } from "./config.js";
import type { AlchemyNetworkId } from "../networks.js";
import { syncWatchAddresses } from "./notifyApi.js";
import { removeWatchlistAddress, upsertWatchlistAddress } from "./store.js";

export type MemberMonitorResult = {
  ok: boolean;
  userId: string;
  address: string;
  action: "connect" | "disconnect";
  family: "evm" | "solana" | "unknown";
  networksAttempted: AlchemyNetworkId[];
  networksSynced: AlchemyNetworkId[];
  persisted: boolean;
  errors: string[];
  note: string;
  liveTrading: false;
  scalableSharedWebhooks: true;
};

const ACTIVE_MONITOR_NETWORKS = new Set<string>(PRODUCTION_ADDRESS_ACTIVITY_NETWORKS);

/** Only owner-approved installed webhooks — never invent extra webhooks or networks. */
function configuredMonitorNetworks(env: Record<string, string | undefined>): AlchemyNetworkId[] {
  return listInstalledAddressWebhooks(env)
    .map((n) => n.network)
    .filter((n) => ACTIVE_MONITOR_NETWORKS.has(n));
}

function configuredEvmNetworks(env: Record<string, string | undefined>): AlchemyNetworkId[] {
  return configuredMonitorNetworks(env).filter((n) => n !== "solana-mainnet");
}

function looksSolana(address: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) && !address.startsWith("0x");
}

/**
 * On member wallet connect: persist binding + add public EVM address to all configured
 * shared Address Activity webhooks (batch Notify API). Solana addresses are persisted
 * only (Helius is disabled for now; no Helius realtime path is active).
 */
export async function onMemberWalletConnect(input: {
  env: Record<string, string | undefined>;
  userId: string;
  address: string;
  networkHint?: string;
  fetchImpl?: typeof fetch;
}): Promise<MemberMonitorResult> {
  const address = input.address.trim();
  const errors: string[] = [];
  const networksSynced: AlchemyNetworkId[] = [];

  if (isEvmAddress(address)) {
    const networks = configuredEvmNetworks(input.env);
    if (!networks.length) {
      await upsertWatchlistAddress(input.env, {
        network: "eth-mainnet",
        address,
        source: "system",
        customerKey: input.userId,
        label: "member_connect_pending_webhook_ids",
      });
      return {
        ok: false,
        userId: input.userId,
        address,
        action: "connect",
        family: "evm",
        networksAttempted: [],
        networksSynced: [],
        persisted: true,
        errors: ["no_configured_address_activity_webhook_ids"],
        note: "Address stored for the member. Configure ALCHEMY_ADDRESS_WEBHOOK_ID_* + ALCHEMY_NOTIFY_AUTH_TOKEN so shared webhooks can be updated automatically.",
        liveTrading: false,
        scalableSharedWebhooks: true,
      };
    }

    for (const network of networks) {
      await upsertWatchlistAddress(input.env, {
        network,
        address,
        source: "system",
        customerKey: input.userId,
        label: "member_connect",
      });
      const sync = await syncWatchAddresses({
        env: input.env,
        network,
        addressesToAdd: [address],
        addressesToRemove: [],
        fetchImpl: input.fetchImpl,
      });
      if (sync.ok) networksSynced.push(network);
      else if (sync.error) errors.push(`${network}:${sync.error}`);
    }

    return {
      ok: networksSynced.length > 0,
      userId: input.userId,
      address,
      action: "connect",
      family: "evm",
      networksAttempted: networks,
      networksSynced,
      persisted: true,
      errors,
      note: "Member EVM address synced onto shared Alchemy Address Activity webhooks (not one webhook per wallet).",
      liveTrading: false,
      scalableSharedWebhooks: true,
    };
  }

  if (looksSolana(address)) {
    await upsertWatchlistAddress(input.env, {
      network: "solana-mainnet",
      address,
      source: "system",
      customerKey: input.userId,
      label: "member_connect_solana",
    });
    const solConfigured = configuredMonitorNetworks(input.env).includes("solana-mainnet");
    if (solConfigured) {
      const sync = await syncWatchAddresses({
        env: input.env,
        network: "solana-mainnet",
        addressesToAdd: [address],
        addressesToRemove: [],
        fetchImpl: input.fetchImpl,
      });
      return {
        ok: sync.ok,
        userId: input.userId,
        address,
        action: "connect",
        family: "solana",
        networksAttempted: ["solana-mainnet"],
        networksSynced: sync.ok ? ["solana-mainnet"] : [],
        persisted: true,
        errors: sync.ok ? [] : [sync.error || "solana_sync_failed"],
        note: sync.ok
          ? "Solana member wallet synced onto shared Alchemy Solana webhook (public address only)."
          : "Solana address persisted locally; Alchemy Solana webhook sync failed — check webhook id + auth token.",
        liveTrading: false,
        scalableSharedWebhooks: true,
      };
    }
    return {
      ok: true,
      userId: input.userId,
      address,
      action: "connect",
      family: "solana",
      networksAttempted: [],
      networksSynced: [],
      persisted: true,
      errors: [],
      note: "Solana member wallet recorded. Set ALCHEMY_ADDRESS_WEBHOOK_ID_SOLANA_MAINNET to enable Alchemy realtime; Helius is disabled for now; Alchemy/Flux/public RPC cover Solana reads.",
      liveTrading: false,
      scalableSharedWebhooks: true,
    };
  }

  return {
    ok: false,
    userId: input.userId,
    address,
    action: "connect",
    family: "unknown",
    networksAttempted: [],
    networksSynced: [],
    persisted: false,
    errors: ["unsupported_address"],
    note: "Provide a public EVM 0x address or Solana address. No custody; monitoring is read-only.",
    liveTrading: false,
    scalableSharedWebhooks: true,
  };
}

export async function onMemberWalletDisconnect(input: {
  env: Record<string, string | undefined>;
  userId: string;
  address: string;
  fetchImpl?: typeof fetch;
}): Promise<MemberMonitorResult> {
  const address = input.address.trim();
  const errors: string[] = [];
  const networksSynced: AlchemyNetworkId[] = [];

  if (isEvmAddress(address)) {
    const networks = configuredEvmNetworks(input.env);
    for (const network of networks) {
      await removeWatchlistAddress(input.env, network, address);
      const sync = await syncWatchAddresses({
        env: input.env,
        network,
        addressesToAdd: [],
        addressesToRemove: [address],
        fetchImpl: input.fetchImpl,
      });
      if (sync.ok) networksSynced.push(network);
      else if (sync.error) errors.push(`${network}:${sync.error}`);
    }
    return {
      ok: errors.length === 0 || networksSynced.length > 0,
      userId: input.userId,
      address,
      action: "disconnect",
      family: "evm",
      networksAttempted: networks,
      networksSynced,
      persisted: true,
      errors,
      note: "Member EVM address removed from shared Alchemy watchlists where configured.",
      liveTrading: false,
      scalableSharedWebhooks: true,
    };
  }

  if (looksSolana(address)) {
    await removeWatchlistAddress(input.env, "solana-mainnet", address);
    const solConfigured = configuredMonitorNetworks(input.env).includes("solana-mainnet");
    if (solConfigured) {
      const sync = await syncWatchAddresses({
        env: input.env,
        network: "solana-mainnet",
        addressesToAdd: [],
        addressesToRemove: [address],
        fetchImpl: input.fetchImpl,
      });
      if (sync.ok) networksSynced.push("solana-mainnet");
      else if (sync.error) errors.push(sync.error);
    }
    return {
      ok: errors.length === 0,
      userId: input.userId,
      address,
      action: "disconnect",
      family: "solana",
      networksAttempted: solConfigured ? ["solana-mainnet"] : [],
      networksSynced,
      persisted: true,
      errors,
      note: "Solana member wallet binding removed from SyNexus records and Alchemy webhook when configured.",
      liveTrading: false,
      scalableSharedWebhooks: true,
    };
  }

  return {
    ok: false,
    userId: input.userId,
    address,
    action: "disconnect",
    family: "unknown",
    networksAttempted: [],
    networksSynced: [],
    persisted: false,
    errors: ["unsupported_address"],
    note: "Unsupported address for disconnect.",
    liveTrading: false,
    scalableSharedWebhooks: true,
  };
}
