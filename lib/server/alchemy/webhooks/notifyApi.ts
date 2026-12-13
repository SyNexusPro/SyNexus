/**
 * Alchemy Notify API — manage Address Activity webhook address lists.
 * Auth: X-Alchemy-Token = ALCHEMY_NOTIFY_AUTH_TOKEN
 * Docs: https://www.alchemy.com/docs/data/webhooks/webhooks-api-endpoints/update-webhook-addresses
 */
import { alchemyNotifyAuthToken, alchemyWebhookIdForNetwork } from "./config.js";
import type { AlchemyNetworkId } from "../networks.js";

const UPDATE_URL = "https://dashboard.alchemy.com/api/update-webhook-addresses";
const LIST_URL = "https://dashboard.alchemy.com/api/webhook-addresses";
const BATCH = 500;

export type NotifyUpdateResult = {
  ok: boolean;
  network: AlchemyNetworkId;
  webhookId: string | null;
  added: number;
  removed: number;
  batches: number;
  error?: string;
};

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export async function updateWebhookAddresses(input: {
  env: Record<string, string | undefined>;
  webhookId: string;
  addressesToAdd?: string[];
  addressesToRemove?: string[];
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; batches: number; error?: string }> {
  const token = alchemyNotifyAuthToken(input.env);
  if (!token) return { ok: false, batches: 0, error: "ALCHEMY_NOTIFY_AUTH_TOKEN missing" };
  const add = (input.addressesToAdd || []).map((a) => a.trim()).filter(Boolean);
  const remove = (input.addressesToRemove || []).map((a) => a.trim()).filter(Boolean);
  if (!add.length && !remove.length) return { ok: true, batches: 0 };

  const addChunks = chunk(add, BATCH);
  const removeChunks = chunk(remove, BATCH);
  const rounds = Math.max(addChunks.length, removeChunks.length, 1);
  const fetchImpl = input.fetchImpl || fetch;

  for (let i = 0; i < rounds; i += 1) {
    const body = {
      webhook_id: input.webhookId,
      addresses_to_add: addChunks[i] || [],
      addresses_to_remove: removeChunks[i] || [],
    };
    const response = await fetchImpl(UPDATE_URL, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "X-Alchemy-Token": token,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => "");
      return {
        ok: false,
        batches: i,
        error: `notify_update_failed:${response.status}:${text.slice(0, 180)}`,
      };
    }
  }
  return { ok: true, batches: rounds };
}

export async function syncWatchAddresses(input: {
  env: Record<string, string | undefined>;
  network: AlchemyNetworkId;
  addressesToAdd?: string[];
  addressesToRemove?: string[];
  fetchImpl?: typeof fetch;
}): Promise<NotifyUpdateResult> {
  const webhookId = alchemyWebhookIdForNetwork(input.env, input.network);
  if (!webhookId) {
    return {
      ok: false,
      network: input.network,
      webhookId: null,
      added: 0,
      removed: 0,
      batches: 0,
      error: `No ALCHEMY_ADDRESS_WEBHOOK_ID configured for ${input.network}`,
    };
  }
  const added = (input.addressesToAdd || []).length;
  const removed = (input.addressesToRemove || []).length;
  const result = await updateWebhookAddresses({
    env: input.env,
    webhookId,
    addressesToAdd: input.addressesToAdd,
    addressesToRemove: input.addressesToRemove,
    fetchImpl: input.fetchImpl,
  });
  return {
    ok: result.ok,
    network: input.network,
    webhookId,
    added: result.ok ? added : 0,
    removed: result.ok ? removed : 0,
    batches: result.batches,
    error: result.error,
  };
}

export async function listWebhookAddresses(input: {
  env: Record<string, string | undefined>;
  webhookId: string;
  limit?: number;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; addresses: string[]; error?: string }> {
  const token = alchemyNotifyAuthToken(input.env);
  if (!token) return { ok: false, addresses: [], error: "ALCHEMY_NOTIFY_AUTH_TOKEN missing" };
  const limit = Math.min(Math.max(input.limit || 100, 1), 100);
  const url = `${LIST_URL}?webhook_id=${encodeURIComponent(input.webhookId)}&limit=${limit}`;
  const response = await (input.fetchImpl || fetch)(url, {
    method: "GET",
    headers: { "X-Alchemy-Token": token, Accept: "application/json" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    return { ok: false, addresses: [], error: `list_failed:${response.status}` };
  }
  const body = (await response.json().catch(() => null)) as {
    data?: string[];
    addresses?: string[];
  } | null;
  const addresses = Array.isArray(body?.data)
    ? body!.data!
    : Array.isArray(body?.addresses)
      ? body!.addresses!
      : [];
  return { ok: true, addresses: addresses.filter((a) => typeof a === "string") };
}
