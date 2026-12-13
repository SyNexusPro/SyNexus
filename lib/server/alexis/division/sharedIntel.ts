/**
 * Shared verified market intelligence for the five Alexis roles.
 * Snapshots are recorded observations. Missing fields stay null.
 */
export type SharedMarketSnapshot = {
  chain: string;
  mint: string;
  symbol: string | null;
  observedAt: string;
  sources: Array<{
    source: string;
    upstream: string;
    status: "live" | "cached" | "missing" | "inactive" | "unavailable";
    priceUsd: number | null;
    liquidityUsd: number | null;
    volumeUsd: number | null;
    buys: number | null;
    sells: number | null;
    observedAt: string;
    detail: string;
  }>;
  signals: string[];
  missingMarketData: boolean;
  inactiveMarket: boolean;
};

const snapshots = new Map<string, SharedMarketSnapshot>();
const history = new Map<string, SharedMarketSnapshot[]>();

function keyOf(chain: string, mint: string) {
  return `${chain}:${mint}`;
}

export function publishSharedSnapshot(snapshot: SharedMarketSnapshot) {
  const key = keyOf(snapshot.chain, snapshot.mint);
  snapshots.set(key, snapshot);
  const rows = history.get(key) ?? [];
  rows.push(snapshot);
  history.set(key, rows.slice(-24));
}

export function readSharedSnapshot(chain: string, mint: string): SharedMarketSnapshot | null {
  return snapshots.get(keyOf(chain, mint)) ?? null;
}

export function previousSharedSnapshot(chain: string, mint: string): SharedMarketSnapshot | null {
  const rows = history.get(keyOf(chain, mint)) ?? [];
  return rows.length >= 2 ? rows[rows.length - 2] : null;
}

export function listSharedSnapshots(): SharedMarketSnapshot[] {
  return [...snapshots.values()];
}

export function resetSharedIntelForTests() {
  snapshots.clear();
  history.clear();
}
