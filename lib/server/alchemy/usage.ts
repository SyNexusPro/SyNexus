/**
 * In-process Alchemy API usage counters (no secrets).
 * Per isolate — useful for owner smoke / observability, not billing.
 */

import type { AlchemyNetworkId } from "./networks.js";

export type UsageBucket = {
  network: AlchemyNetworkId | "all";
  calls: number;
  cacheHits: number;
  errors: number;
  rateLimited: number;
  lastAt: string | null;
};

const byNetwork = new Map<AlchemyNetworkId, UsageBucket>();
const globalBucket: UsageBucket = {
  network: "all",
  calls: 0,
  cacheHits: 0,
  errors: 0,
  rateLimited: 0,
  lastAt: null,
};

function touch(network: AlchemyNetworkId): UsageBucket {
  let row = byNetwork.get(network);
  if (!row) {
    row = { network, calls: 0, cacheHits: 0, errors: 0, rateLimited: 0, lastAt: null };
    byNetwork.set(network, row);
  }
  return row;
}

export function noteAlchemyCall(network: AlchemyNetworkId): void {
  const now = new Date().toISOString();
  const row = touch(network);
  row.calls += 1;
  row.lastAt = now;
  globalBucket.calls += 1;
  globalBucket.lastAt = now;
}

export function noteAlchemyCacheHit(network: AlchemyNetworkId): void {
  touch(network).cacheHits += 1;
  globalBucket.cacheHits += 1;
}

export function noteAlchemyError(network: AlchemyNetworkId, rateLimited = false): void {
  const row = touch(network);
  row.errors += 1;
  globalBucket.errors += 1;
  if (rateLimited) {
    row.rateLimited += 1;
    globalBucket.rateLimited += 1;
  }
}

export function alchemyUsageSnapshot(): { global: UsageBucket; networks: UsageBucket[] } {
  return {
    global: { ...globalBucket },
    networks: [...byNetwork.values()].map((r) => ({ ...r })),
  };
}

export function resetAlchemyUsage(): void {
  byNetwork.clear();
  globalBucket.calls = 0;
  globalBucket.cacheHits = 0;
  globalBucket.errors = 0;
  globalBucket.rateLimited = 0;
  globalBucket.lastAt = null;
}
