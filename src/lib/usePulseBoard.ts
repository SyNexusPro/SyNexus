import { useEffect, useMemo, useState } from "react";
import { canonicalSolanaMint } from "./token/canonicalTokens";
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

type ApiPulseRow = {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number;
  href: string;
  rank: number;
};

const PULSE_SIZE = 100;
/** Server board refreshes ~20s; poll a touch slower to avoid stampedes. */
const BOARD_MS = 25_000;

/**
 * Ordered Pulse board: top 100 by market cap.
 * Rank + minute prices come from `/api/markets/pulse` (CoinGecko + Binance + Jupiter).
 * Live Solana tape overlays a row only when its mint is the verified mint for that ticker.
 */
export function usePulseBoard(enabled: boolean): {
  rows: PulseRow[];
  loading: boolean;
  updatedAt: number | null;
} {
  const { tokens: liveTokens } = useOracleMarketFeed({ enabled, intervalMs: 1_000 });
  const [boardRows, setBoardRows] = useState<PulseRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function loadBoard() {
      try {
        const response = await fetch("/api/markets/pulse", {
          signal: AbortSignal.timeout(15_000),
        });
        if (!response.ok) throw new Error(`pulse ${response.status}`);
        const json = (await response.json()) as {
          updatedAt?: number;
          rows?: ApiPulseRow[];
        };
        const rows = Array.isArray(json.rows) ? json.rows : [];
        if (cancelled) return;
        setBoardRows(
          rows.slice(0, PULSE_SIZE).map((row, index) => ({
            id: row.id,
            symbol: row.symbol,
            name: row.name,
            priceUsd: row.priceUsd,
            change24hPct: row.change24hPct,
            href: row.href || `/token/${encodeURIComponent(row.id)}`,
            source: "market" as const,
            rank: row.rank || index + 1,
          })),
        );
        if (rows.length) {
          setUpdatedAt(typeof json.updatedAt === "number" ? json.updatedAt : Date.now());
        }
      } catch {
        /* keep last good board; first-load failure drops to Pulse unavailable */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadBoard();
    const timer = window.setInterval(() => void loadBoard(), BOARD_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);

  const rows = useMemo(() => {
    if (!boardRows.length) return [];
    const liveByMint = new Map(
      liveTokens.flatMap((token) => (token.mintAddress ? [[token.mintAddress, token] as const] : [])),
    );

    return boardRows.map((row, index) => {
      const mint = canonicalSolanaMint(row.symbol);
      const live = mint ? liveByMint.get(mint) : undefined;
      const sameAsset =
        Boolean(live) &&
        live!.symbol.trim().toUpperCase() === row.symbol.trim().toUpperCase() &&
        live!.name.trim().toLowerCase() === row.name.trim().toLowerCase();
      if (!live || !sameAsset || !(live.priceUsd > 0)) {
        return { ...row, rank: index + 1 };
      }
      return {
        ...row,
        priceUsd: live.priceUsd,
        change24hPct: live.change24hPct,
        source: "live" as const,
        href: `/token/${encodeURIComponent(live.id)}`,
        rank: index + 1,
      };
    });
  }, [boardRows, liveTokens]);

  return { rows, loading: loading && !rows.length, updatedAt };
}
