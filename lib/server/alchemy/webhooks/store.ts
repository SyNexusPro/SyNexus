/**
 * Secure storage for Alchemy Address Activity events.
 * Prefers Supabase (service role). Falls back to process-local memory when DB unavailable.
 * Deduplicates on event identity (webhook id + activity unique id / hash).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminKey } from "../../supabaseKeys.js";

export type StoredAlchemyActivity = {
  eventId: string;
  webhookId: string | null;
  network: string | null;
  category: string | null;
  fromAddress: string | null;
  toAddress: string | null;
  hash: string | null;
  asset: string | null;
  value: string | null;
  blockNum: string | null;
  watchedAddress: string | null;
  payload: Record<string, unknown>;
  receivedAt: string;
};

type Env = Record<string, string | undefined>;

const memoryEvents = new Map<string, StoredAlchemyActivity>();
const MEMORY_MAX = 2000;

function admin(env: Env): SupabaseClient | null {
  const url = env.VITE_SUPABASE_URL || env.SUPABASE_URL;
  // Prefer secret/service role; never use publishable/anon keys for webhook storage.
  const key = supabaseAdminKey(env);
  if (!url?.trim() || !key?.trim()) return null;
  return createClient(url.trim(), key.trim(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function memoryPut(row: StoredAlchemyActivity): "inserted" | "duplicate" {
  if (memoryEvents.has(row.eventId)) return "duplicate";
  if (memoryEvents.size >= MEMORY_MAX) {
    const first = memoryEvents.keys().next().value;
    if (first) memoryEvents.delete(first);
  }
  memoryEvents.set(row.eventId, row);
  return "inserted";
}

export function resetAlchemyWebhookMemoryStore(): void {
  memoryEvents.clear();
}

export async function storeAlchemyActivityEvent(
  env: Env,
  row: StoredAlchemyActivity,
): Promise<{ stored: boolean; duplicate: boolean; backend: "supabase" | "memory" }> {
  const client = admin(env);
  if (!client) {
    const status = memoryPut(row);
    return {
      stored: status === "inserted",
      duplicate: status === "duplicate",
      backend: "memory",
    };
  }

  const { error } = await client.from("alchemy_webhook_events").insert({
    event_id: row.eventId,
    webhook_id: row.webhookId,
    network: row.network,
    category: row.category,
    from_address: row.fromAddress,
    to_address: row.toAddress,
    tx_hash: row.hash,
    asset: row.asset,
    value_text: row.value,
    block_num: row.blockNum,
    watched_address: row.watchedAddress,
    payload: row.payload,
    received_at: row.receivedAt,
  });

  if (error) {
    if (/duplicate|unique|23505/i.test(error.message || "")) {
      return { stored: false, duplicate: true, backend: "supabase" };
    }
    // Fall back to memory so we do not drop events if migration not applied yet.
    const status = memoryPut(row);
    return {
      stored: status === "inserted",
      duplicate: status === "duplicate",
      backend: "memory",
    };
  }
  return { stored: true, duplicate: false, backend: "supabase" };
}

export async function upsertWatchlistAddress(
  env: Env,
  input: {
    network: string;
    address: string;
    source: "hera" | "alexis" | "owner" | "system";
    label?: string | null;
    customerKey?: string | null;
  },
): Promise<{ ok: boolean; error?: string }> {
  const client = admin(env);
  const now = new Date().toISOString();
  if (!client) {
    return { ok: true }; // local/dev without DB — Notify API sync is still authoritative
  }
  const { error } = await client.from("alchemy_watchlist_addresses").upsert(
    {
      network: input.network,
      address: input.address.toLowerCase(),
      source: input.source,
      label: input.label || null,
      customer_key: input.customerKey || null,
      updated_at: now,
      created_at: now,
    },
    { onConflict: "network,address" },
  );
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function removeWatchlistAddress(
  env: Env,
  network: string,
  address: string,
): Promise<{ ok: boolean; error?: string }> {
  const client = admin(env);
  if (!client) return { ok: true };
  const { error } = await client
    .from("alchemy_watchlist_addresses")
    .delete()
    .eq("network", network)
    .eq("address", address.toLowerCase());
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
