import type { TokenSource, UniversalToken } from "./universalToken";

function tokenKey(token: Pick<UniversalToken, "chain" | "mint">): string {
  return `${token.chain.toLowerCase()}:${token.mint}`;
}

function prefer(
  current: number | null,
  next: number | null,
  nextSource: TokenSource,
  currentSources: TokenSource[],
): number | null {
  if (next == null) return current;
  if (current == null) return next;
  if (nextSource !== "synexus") return next;
  if (currentSources.every((source) => source === "synexus")) return next;
  return current;
}

/** Keep the deeper measured pool. A thinner later reading must not replace it. */
function richer(current: number | null, next: number | null): number | null {
  if (next == null) return current;
  if (current == null) return next;
  return Math.max(current, next);
}

export function mergeResolvedTokens(rows: UniversalToken[]): UniversalToken[] {
  const byKey = new Map<string, UniversalToken>();
  for (const row of rows) {
    const key = tokenKey(row);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...row, sources: [...row.sources] });
      continue;
    }
    const sources = [...new Set([...prev.sources, ...row.sources])];
    const richerLiq = (row.liquidityUsd ?? -1) > (prev.liquidityUsd ?? -1);
    byKey.set(key, {
      ...prev,
      pool: richerLiq && row.pool ? row.pool : prev.pool ?? row.pool,
      exchange: richerLiq && row.exchange ? row.exchange : prev.exchange ?? row.exchange,
      symbol: prev.symbol === "UNKNOWN" ? row.symbol : prev.symbol,
      name: prev.name === "Unindexed mint" ? row.name : prev.name,
      priceUsd: prefer(prev.priceUsd, row.priceUsd, row.source, prev.sources),
      change24hPct: prefer(prev.change24hPct, row.change24hPct, row.source, prev.sources),
      liquidityUsd: richer(prev.liquidityUsd, row.liquidityUsd),
      volume24hUsd: richer(prev.volume24hUsd, row.volume24hUsd),
      marketCapUsd: prefer(prev.marketCapUsd, row.marketCapUsd, row.source, prev.sources),
      source: sources[0] ?? prev.source,
      sources,
      fetchedAt: Math.max(prev.fetchedAt, row.fetchedAt),
      confidence: Math.min(0.95, 0.35 + sources.length * 0.25),
    });
  }
  return [...byKey.values()];
}
