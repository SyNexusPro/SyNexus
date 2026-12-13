/**
 * Pyth price history via DouroLabs gateway (Bearer key, server-only).
 * Env: PYTH_API_URL (default https://pyth.dourolabs.app), PYTH_API_KEY.
 * Never invent prices. Missing/unkeyed reads stay UNAVAILABLE / NOT_CONFIGURED.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 30_000;
export const DEFAULT_PYTH_API_URL = "https://pyth.dourolabs.app";
export const DEFAULT_PYTH_HISTORY_PATH = "/v1/fixed_rate@1000ms/history";

export type PythSymbolId = "BTC" | "ETH" | "SOL";

export type PythBar = {
  timeSec: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
};

export type PythBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
  provider: "pyth";
  symbol: string;
  asset: PythSymbolId | string;
  priceUsd: number | null;
  change24hPct: number | null;
  asOf: string | null;
  bars: number;
  summary: string;
  liveTrading: false;
};

const ASSET_SYMBOL: Record<PythSymbolId, string> = {
  BTC: "Crypto.BTC/USD",
  ETH: "Crypto.ETH/USD",
  SOL: "Crypto.SOL/USD",
};

function apiKey(env: Record<string, string | undefined>): string | null {
  const key = (env.PYTH_API_KEY || env.PYTH_BEARER_TOKEN || "").trim();
  return key.length > 8 && key !== "[SENSITIVE]" ? key : null;
}

export function pythApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.PYTH_API_URL || DEFAULT_PYTH_API_URL).trim().replace(/\/$/, "");
  if (!raw.startsWith("https://")) return DEFAULT_PYTH_API_URL;
  return raw;
}

export function pythHistoryPath(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.PYTH_HISTORY_PATH || DEFAULT_PYTH_HISTORY_PATH).trim();
  if (!raw.startsWith("/")) return DEFAULT_PYTH_HISTORY_PATH;
  return raw;
}

export function pythConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(apiKey(env));
}

export function resolvePythSymbol(query: string): { asset: PythSymbolId | string; symbol: string } {
  const q = query.trim().toUpperCase().replace(/\s+/g, "");
  if (q === "BTC" || q === "BITCOIN" || q === "BTCUSD" || q === "BTC/USD" || q.includes("CRYPTO.BTC")) {
    return { asset: "BTC", symbol: ASSET_SYMBOL.BTC };
  }
  if (q === "ETH" || q === "ETHEREUM" || q === "ETHUSD" || q === "ETH/USD" || q.includes("CRYPTO.ETH")) {
    return { asset: "ETH", symbol: ASSET_SYMBOL.ETH };
  }
  if (q === "SOL" || q === "SOLANA" || q === "SOLUSD" || q === "SOL/USD" || q.includes("CRYPTO.SOL")) {
    return { asset: "SOL", symbol: ASSET_SYMBOL.SOL };
  }
  if (query.includes("/") || query.startsWith("Crypto.")) {
    return { asset: query.trim(), symbol: query.trim() };
  }
  return { asset: "SOL", symbol: ASSET_SYMBOL.SOL };
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

type HistoryPayload = {
  s?: string;
  t?: unknown[];
  o?: unknown[];
  h?: unknown[];
  l?: unknown[];
  c?: unknown[];
  v?: unknown[];
  errmsg?: string;
};

function parseBars(payload: HistoryPayload): PythBar[] {
  const times = Array.isArray(payload.t) ? payload.t : [];
  const opens = Array.isArray(payload.o) ? payload.o : [];
  const highs = Array.isArray(payload.h) ? payload.h : [];
  const lows = Array.isArray(payload.l) ? payload.l : [];
  const closes = Array.isArray(payload.c) ? payload.c : [];
  const vols = Array.isArray(payload.v) ? payload.v : [];
  const out: PythBar[] = [];
  for (let i = 0; i < times.length; i += 1) {
    const timeSec = num(times[i]);
    const close = num(closes[i]);
    if (timeSec == null || close == null) continue;
    out.push({
      timeSec,
      open: num(opens[i]) ?? close,
      high: num(highs[i]) ?? close,
      low: num(lows[i]) ?? close,
      close,
      volume: num(vols[i]),
    });
  }
  return out;
}

export async function fetchPythHistory(input: {
  symbol: string;
  fromSec: number;
  toSec: number;
  resolution?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; bars: PythBar[]; error?: string }> {
  const env = input.env || process.env;
  const key = apiKey(env);
  if (!key) return { ok: false, status: 0, bars: [], error: "not_configured" };
  const params = new URLSearchParams({
    symbol: input.symbol,
    from: String(Math.floor(input.fromSec)),
    to: String(Math.floor(input.toSec)),
    resolution: input.resolution || "1D",
  });
  const url = `${pythApiBase(env)}${pythHistoryPath(env)}?${params.toString()}`;
  try {
    const res = await fetchWithRetry(
      url,
      {
        method: "GET",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${key}`,
        },
        timeoutMs: 12_000,
        retries: 1,
      },
      input.fetchImpl || fetch,
    );
    const json = (await res.json().catch(() => null)) as HistoryPayload | null;
    if (!res.ok || !json) {
      return { ok: false, status: res.status, bars: [], error: `HTTP ${res.status}` };
    }
    if (json.s && json.s !== "ok") {
      return { ok: false, status: res.status, bars: [], error: json.errmsg || json.s };
    }
    return { ok: true, status: res.status, bars: parseBars(json) };
  } catch (err) {
    return { ok: false, status: 0, bars: [], error: err instanceof Error ? err.message : "error" };
  }
}

/** Latest close + approx 24h change from daily bars. */
export async function fetchPythPriceBrief(
  query: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<PythBrief> {
  if (!pythConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "pyth",
      symbol: "",
      asset: query,
      priceUsd: null,
      change24hPct: null,
      asOf: null,
      bars: 0,
      summary: "Pyth: NOT_CONFIGURED — PYTH_API_KEY absent. Do not invent a price.",
      liveTrading: false,
    };
  }

  const { asset, symbol } = resolvePythSymbol(query);
  const cacheKey = `pyth:brief:${symbol}`;
  const cached = cacheGetJson<PythBrief>(cacheKey);
  if (cached) return { ...cached, freshness: "CACHED" };

  const toSec = Math.floor(Date.now() / 1000);
  const fromSec = toSec - 14 * 86_400;
  const hist = await fetchPythHistory({ symbol, fromSec, toSec, resolution: "1D", env, fetchImpl });
  if (!hist.ok || hist.bars.length === 0) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "pyth",
      symbol,
      asset,
      priceUsd: null,
      change24hPct: null,
      asOf: null,
      bars: 0,
      summary: `Pyth: UNAVAILABLE for ${symbol} (${hist.error || "empty"}). Do not invent a price.`,
      liveTrading: false,
    };
  }

  const last = hist.bars[hist.bars.length - 1]!;
  const prev = hist.bars.length >= 2 ? hist.bars[hist.bars.length - 2]! : null;
  const change24hPct =
    prev && prev.close > 0 ? ((last.close - prev.close) / prev.close) * 100 : null;
  const asOf = new Date(last.timeSec * 1000).toISOString();
  const brief: PythBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "pyth",
    symbol,
    asset,
    priceUsd: last.close,
    change24hPct,
    asOf,
    bars: hist.bars.length,
    summary: `Pyth LIVE ${symbol}: $${last.close.toLocaleString("en-US", {
      maximumFractionDigits: last.close >= 1 ? 4 : 8,
    })}${
      change24hPct == null ? "" : ` (≈ ${change24hPct >= 0 ? "+" : ""}${change24hPct.toFixed(2)}% vs prior daily bar)`
    } as of ${asOf}. Oracle history — not an order and not a safety clearance.`,
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief, CACHE_TTL_MS);
  return brief;
}

export async function fetchPythMajorsBrief(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!pythConfigured(env)) {
    return "Pyth: NOT_CONFIGURED — PYTH_API_KEY absent. Do not invent oracle prices.";
  }
  const rows = await Promise.all(
    (["BTC", "ETH", "SOL"] as const).map((asset) => fetchPythPriceBrief(asset, env, fetchImpl)),
  );
  return ["Pyth oracle majors (read-only):", ...rows.map((row) => `- ${row.summary}`)].join("\n");
}
