/**
 * Hera / Alexis watchlist management for Alchemy Address Activity webhooks.
 * Read-only chain monitoring — never signs or trades.
 */
import { isEvmAddress } from "../client.js";
import { isAlchemyNetworkId, type AlchemyNetworkId } from "../networks.js";
import {
  ADDRESS_ACTIVITY_NETWORKS,
  alchemyWebhookIdForNetwork,
  listConfiguredAddressWebhooks,
  listInstalledAddressWebhooks,
} from "./config.js";
import { syncWatchAddresses } from "./notifyApi.js";
import { removeWatchlistAddress, upsertWatchlistAddress } from "./store.js";

export type WatchlistActor = "hera" | "alexis" | "owner" | "system";

export type WatchlistMutationResult = {
  ok: boolean;
  network: AlchemyNetworkId;
  address: string;
  action: "add" | "remove";
  notifySynced: boolean;
  error?: string;
};

function normalizeNetwork(raw: string | undefined): AlchemyNetworkId | null {
  const v = (raw || "eth-mainnet").trim().toLowerCase();
  if (!isAlchemyNetworkId(v)) return null;
  return v;
}

export function watchlistCapabilitySnapshot(env: Record<string, string | undefined>) {
  return {
    at: new Date().toISOString(),
    readOnly: true,
    liveTrading: false,
    networks: listConfiguredAddressWebhooks(env),
    installed: listInstalledAddressWebhooks(env),
    note: "Only installed shared webhooks are synced. Solana is not installed here (Helius disabled for now). Testnets/Optimism/UTXO Address Activity are not installed.",
  };
}

export async function addAddressToWatchlist(input: {
  env: Record<string, string | undefined>;
  network?: string;
  address: string;
  source: WatchlistActor;
  label?: string;
  customerKey?: string;
  fetchImpl?: typeof fetch;
}): Promise<WatchlistMutationResult> {
  const network = normalizeNetwork(input.network);
  const address = input.address.trim();
  if (!network) {
    return {
      ok: false,
      network: "eth-mainnet",
      address,
      action: "add",
      notifySynced: false,
      error: "unsupported_network",
    };
  }
  const support = ADDRESS_ACTIVITY_NETWORKS.find((n) => n.network === network);
  if (!support?.addressActivitySupported) {
    return {
      ok: false,
      network,
      address,
      action: "add",
      notifySynced: false,
      error: support?.note || "address_activity_unsupported",
    };
  }
  if (!isEvmAddress(address)) {
    return {
      ok: false,
      network,
      address,
      action: "add",
      notifySynced: false,
      error: "invalid_evm_address",
    };
  }
  if (!alchemyWebhookIdForNetwork(input.env, network)) {
    return {
      ok: false,
      network,
      address,
      action: "add",
      notifySynced: false,
      error: `Missing webhook id env for ${network}`,
    };
  }

  await upsertWatchlistAddress(input.env, {
    network,
    address,
    source: input.source,
    label: input.label,
    customerKey: input.customerKey,
  });

  const sync = await syncWatchAddresses({
    env: input.env,
    network,
    addressesToAdd: [address],
    addressesToRemove: [],
    fetchImpl: input.fetchImpl,
  });

  return {
    ok: sync.ok,
    network,
    address,
    action: "add",
    notifySynced: sync.ok,
    error: sync.error,
  };
}

export async function removeAddressFromWatchlist(input: {
  env: Record<string, string | undefined>;
  network?: string;
  address: string;
  fetchImpl?: typeof fetch;
}): Promise<WatchlistMutationResult> {
  const network = normalizeNetwork(input.network);
  const address = input.address.trim();
  if (!network) {
    return {
      ok: false,
      network: "eth-mainnet",
      address,
      action: "remove",
      notifySynced: false,
      error: "unsupported_network",
    };
  }
  if (!isEvmAddress(address)) {
    return {
      ok: false,
      network,
      address,
      action: "remove",
      notifySynced: false,
      error: "invalid_evm_address",
    };
  }

  await removeWatchlistAddress(input.env, network, address);
  const sync = await syncWatchAddresses({
    env: input.env,
    network,
    addressesToAdd: [],
    addressesToRemove: [address],
    fetchImpl: input.fetchImpl,
  });

  return {
    ok: sync.ok,
    network,
    address,
    action: "remove",
    notifySynced: sync.ok,
    error: sync.error,
  };
}
