import { useEffect, useMemo, useState } from "react";
import { fetchGlobalCryptoMarkets } from "./globalMarkets";
import { useOracleMarketFeed } from "./useOracleMarketFeed";

export type PulseRow = {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number;
  /** Route into the existing token chart page. */
  href: string;
  source: "live" | "market";
  rank: number;
};

type DexPair = {
  chainId?: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
  volume?: { h24?: number };
  liquidity?: { usd?: number };
  marketCap?: number;
  fdv?: number;
};

const PULSE_SIZE = 100;
const GECKO_MS = 30_000;
const DEX_MS = 12_000;

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

async function fetchDexPulse(limit: number): Promise<PulseRow[]> {
  const response = await fetch("https://api.dexscreener.com/latest/dex/search?q=SOL", {
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) return [];
  const json = (await response.json()) as { pairs?: DexPair[] };
  const pairs = Array.isArray(json.pairs) ? json.pairs : [];
  const best = new Map<string, DexPair>();
  for (const pair of pairs) {
    const mint = pair.baseToken?.address?.trim();
    if (!mint) continue;
    const existing = best.get(mint);
    const vol = num(pair.volume?.h24) ?? 0;
    const prevVol = num(existing?.volume?.h24) ?? 0;
    if (!existing || vol > prevVol) best.set(mint, pair);
  }
  return [...best.values()]
    .sort((a, b) => (num(b.volume?.h24) ?? 0) - (num(a.volume?.h24) ?? 0))
    .slice(0, limit)
    .map((pair, index) => {
      const mint = pair.baseToken?.address?.trim() || `dex-${index}`;
      const symbol = (pair.baseToken?.symbol || "???").toUpperCase();
      const priceUsd = num(pair.priceUsd) ?? 0;
      const change24hPct = num(pair.priceChange?.h24) ?? 0;
      return {
        id: mint,
        symbol,
        name: pair.baseToken?.name?.trim() || symbol,
        priceUsd,
        change24hPct,
        href: `/token/${encodeURIComponent(mint)}`,
        source: "live" as const,
        rank: index + 1,
      };
    });
}

/**
 * Ordered Pulse board: up to 100 coins.
 * Live Solana tape / Dex rows win on price when the symbol matches.
 * Does not alter the SyNScan token pool.
 */
export function usePulseBoard(enabled: boolean): {
  rows: PulseRow[];
  loading: boolean;
  updatedAt: number | null;
} {
  const { tokens: liveTokens } = useOracleMarketFeed({ enabled, intervalMs: 1_000 });
  const [dexRows, setDexRows] = useState<PulseRow[]>([]);
  const [geckoRows, setGeckoRows] = useState<PulseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function loadDex() {
      try {
        const rows = await fetchDexPulse(PULSE_SIZE);
        if (!cancelled && rows.length) {
          setDexRows(rows);
          setUpdatedAt(Date.now());
        }
      } catch {
        /* keep last good board */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    async function loadGecko() {
      try {
        const markets = await fetchGlobalCryptoMarkets(PULSE_SIZE);
        if (cancelled) return;
        setGeckoRows(
          markets.map((row, index) => ({
            id: row.id,
            symbol: row.symbol,
            name: row.name,
            priceUsd: row.price,
            change24hPct: row.changePct ?? 0,
            href: `/token/${encodeURIComponent(row.symbol)}`,
            source: "market" as const,
            rank: index + 1,
          })),
        );
        setUpdatedAt(Date.now());
      } catch {
        /* keep last good board */
      }
    }

    void loadDex();
    void loadGecko();
    const dexTimer = window.setInterval(() => void loadDex(), DEX_MS);
    const geckoTimer = window.setInterval(() => void loadGecko(), GECKO_MS);
    return () => {
      cancelled = true;
      window.clearInterval(dexTimer);
      window.clearInterval(geckoTimer);
    };
  }, [enabled]);

  const rows = useMemo(() => {
    const liveBySymbol = new Map(
      liveTokens.map((token) => [token.symbol.toUpperCase(), token] as const),
    );
    const byKey = new Map<string, PulseRow>();

    for (const row of dexRows) {
      byKey.set(row.id, row);
    }

    for (const row of geckoRows) {
      const live = liveBySymbol.get(row.symbol.toUpperCase());
      if (live) {
        byKey.set(live.mintAddress || live.id, {
          id: live.id,
          symbol: live.symbol,
          name: live.name,
          priceUsd: live.priceUsd,
          change24hPct: live.change24hPct,
          href: `/token/${encodeURIComponent(live.id)}`,
          source: "live",
          rank: row.rank,
        });
        continue;
      }
      if (![...byKey.values()].some((existing) => existing.symbol === row.symbol)) {
        byKey.set(`cg:${row.id}`, row);
      }
    }

    for (const token of liveTokens) {
      const key = token.mintAddress || token.id;
      const existing = byKey.get(key);
      if (existing) {
        byKey.set(key, {
          ...existing,
          priceUsd: token.priceUsd,
          change24hPct: token.change24hPct,
          source: "live",
          href: `/token/${encodeURIComponent(token.id)}`,
        });
      }
    }

    const liveRows = [...byKey.values()].filter((row) => row.source === "live");
    const marketRows = [...byKey.values()].filter((row) => row.source === "market");
    const liveSymbols = new Set(liveRows.map((row) => row.symbol.toUpperCase()));
    const fill = marketRows.filter((row) => !liveSymbols.has(row.symbol.toUpperCase()));
    const ranked = [...liveRows, ...fill].slice(0, PULSE_SIZE);

    return ranked.map((row, index) => ({ ...row, rank: index + 1 }));
  }, [dexRows, geckoRows, liveTokens]);

  return { rows, loading: loading && !rows.length, updatedAt };
}
