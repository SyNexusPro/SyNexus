/**
 * Coinalyze — funding rate + open interest for majors (server-only).
 * Env: COINALYZE_API_KEY, COINALYZE_API_URL (default https://api.coinalyze.net/v1).
 * Advisory context only. Never a trade signal. Never invent numbers.
 */
import {
  cacheGetJson,
  cacheGetStaleJson,
  cacheSetJson,
  dedupeInFlight,
  fetchWithRetry,
  getProviderBreaker,
} from "./httpUtil.js";

const CACHE_TTL_MS = 60_000;
const STALE_TTL_MS = 15 * 60_000;
const COINALYZE_COOLDOWN_MS = 2 * 60_000;
export const DEFAULT_COINALYZE_API_URL = "https://api.coinalyze.net/v1";

/** Binance USDT-perp aggregate symbols used by Coinalyze. */
export const COINALYZE_MAJOR_SYMBOLS = {
  BTC: "BTCUSDT_PERP.A",
  ETH: "ETHUSDT_PERP.A",
  SOL: "SOLUSDT_PERP.A",
} as const;

export type CoinalyzeAsset = keyof typeof COINALYZE_MAJOR_SYMBOLS;

export type CoinalyzeRow = {
  asset: CoinalyzeAsset;
  symbol: string;
  fundingRate: number | null;
  openInterest: number | null;
  openInterestUsd: number | null;
};

export type CoinalyzeBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
  provider: "coinalyze";
  rows: CoinalyzeRow[];
  summary: string;
  liveTrading: false;
};

function apiKey(env: Record<string, string | undefined>): string | null {
  const key = (env.COINALYZE_API_KEY || "").trim();
  return key.length > 6 && key !== "[SENSITIVE]" ? key : null;
}

export function coinalyzeApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.COINALYZE_API_URL || DEFAULT_COINALYZE_API_URL).trim().replace(/\/$/, "");
  if (!raw.startsWith("https://")) return DEFAULT_COINALYZE_API_URL;
  return raw;
}

export function coinalyzeConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(apiKey(env));
}

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) ? n : null;
}

function pickValue(row: Record<string, unknown> | null | undefined): number | null {
  if (!row) return null;
  return (
    num(row.value) ??
    num(row.open_interest) ??
    num(row.openInterest) ??
    num(row.funding_rate) ??
    num(row.fundingRate) ??
    null
  );
}

async function getJson(
  path: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; status: number; json: unknown }> {
  const key = apiKey(env);
  if (!key) return { ok: false, status: 0, json: null };
  // Prefer header auth only — never put the key in the URL (proxy/access-log leakage).
  const url = `${coinalyzeApiBase(env)}${path}`;
  const res = await fetchWithRetry(
    url,
    {
      method: "GET",
      headers: { accept: "application/json", api_key: key },
      timeoutMs: 10_000,
      retries: 1,
    },
    fetchImpl,
  );
  if (!res.ok) return { ok: false, status: res.status, json: null };
  return { ok: true, status: res.status, json: await res.json() };
}

function indexBySymbol(json: unknown): Map<string, Record<string, unknown>> {
  const map = new Map<string, Record<string, unknown>>();
  const rows = Array.isArray(json) ? json : [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const symbol = typeof rec.symbol === "string" ? rec.symbol : "";
    if (symbol) map.set(symbol, rec);
  }
  return map;
}

export async function fetchCoinalyzeMajorsBrief(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<CoinalyzeBrief> {
  const cacheKey = "coinalyze:majors:brief";
  const cached = cacheGetJson<CoinalyzeBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  if (!coinalyzeConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "coinalyze",
      rows: [],
      summary: "Coinalyze: NOT_CONFIGURED (set COINALYZE_API_KEY). Do not invent funding or open interest.",
      liveTrading: false,
    };
  }

  const live = fetchImpl === fetch;
  const breaker = getProviderBreaker("coinalyze");
  if (live && breaker.isOpen()) {
    const stale = cacheGetStaleJson<CoinalyzeBrief>(cacheKey, STALE_TTL_MS);
    if (stale) {
      return {
        ...stale.payload,
        freshness: "CACHED",
        summary: `[STALE ${Math.round(stale.ageMs / 1000)}s — Coinalyze cooldown] ${stale.payload.summary}`,
      };
    }
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "coinalyze",
      rows: [],
      summary: `Coinalyze: UNAVAILABLE (cooldown ${breaker.remainingCooldownSec()}s). Do not invent derivatives data.`,
      liveTrading: false,
    };
  }

  const run = async (): Promise<CoinalyzeBrief> => {
    const symbols = Object.values(COINALYZE_MAJOR_SYMBOLS).join(",");
    try {
      const [funding, oi, oiUsd] = await Promise.all([
        getJson(`/funding-rate?symbols=${encodeURIComponent(symbols)}`, env, fetchImpl),
        getJson(`/open-interest?symbols=${encodeURIComponent(symbols)}&convert_to_usd=false`, env, fetchImpl),
        getJson(`/open-interest?symbols=${encodeURIComponent(symbols)}&convert_to_usd=true`, env, fetchImpl),
      ]);
      if (!funding.ok && !oi.ok) {
        const status = Math.max(funding.status, oi.status);
        if (live) {
          if (status === 429 || status === 404 || status === 403) {
            breaker.recordQuotaOrRestricted(status, `HTTP ${status}`, COINALYZE_COOLDOWN_MS);
          } else {
            breaker.recordFailure(status, `HTTP ${status}`, 2, COINALYZE_COOLDOWN_MS);
          }
        }
        return {
          ok: false,
          freshness: "UNAVAILABLE",
          provider: "coinalyze",
          rows: [],
          summary: `Coinalyze: UNAVAILABLE (HTTP ${status || "n/a"}). Do not invent derivatives data.`,
          liveTrading: false,
        };
      }
      if (live) breaker.recordSuccess(200);
      const fundMap = indexBySymbol(funding.json);
      const oiMap = indexBySymbol(oi.json);
      const oiUsdMap = indexBySymbol(oiUsd.json);
      const rows: CoinalyzeRow[] = (Object.keys(COINALYZE_MAJOR_SYMBOLS) as CoinalyzeAsset[]).map((asset) => {
        const symbol = COINALYZE_MAJOR_SYMBOLS[asset];
        return {
          asset,
          symbol,
          fundingRate: pickValue(fundMap.get(symbol)),
          openInterest: pickValue(oiMap.get(symbol)),
          openInterestUsd: pickValue(oiUsdMap.get(symbol)),
        };
      });
      const bits = rows.map((row) => {
        const fr =
          row.fundingRate != null ? `funding=${(row.fundingRate * 100).toFixed(4)}%` : "funding=n/a";
        const interest =
          row.openInterestUsd != null
            ? `OI≈$${Math.round(row.openInterestUsd).toLocaleString("en-US")}`
            : row.openInterest != null
              ? `OI=${row.openInterest}`
              : "OI=n/a";
        return `${row.asset}: ${fr}, ${interest}`;
      });
      const brief: CoinalyzeBrief = {
        ok: rows.some((r) => r.fundingRate != null || r.openInterest != null || r.openInterestUsd != null),
        freshness: "LIVE",
        provider: "coinalyze",
        rows,
        summary: `Coinalyze LIVE (Binance USDT-perp aggregate): ${bits.join(" · ")}. Derivatives context only — not a buy/sell signal. No live trading.`,
        liveTrading: false,
      };
      if (!brief.ok) {
        brief.freshness = "UNAVAILABLE";
        brief.summary = "Coinalyze: UNAVAILABLE (empty payload). Do not invent funding or open interest.";
      } else {
        cacheSetJson(cacheKey, brief);
      }
      return brief;
    } catch {
      if (live) breaker.recordFailure(0, "network_error", 2, COINALYZE_COOLDOWN_MS);
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "coinalyze",
        rows: [],
        summary: "Coinalyze: UNAVAILABLE (request failed). Do not invent funding or open interest.",
        liveTrading: false,
      };
    }
  };
  return live ? dedupeInFlight(cacheKey, run) : run();
}

export async function fetchCoinalyzeAssetBrief(
  asset: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const majors = await fetchCoinalyzeMajorsBrief(env, fetchImpl);
  const wanted = asset.trim().toUpperCase();
  if (wanted === "MAJORS" || !wanted) return majors.summary;
  const row = majors.rows.find((r) => r.asset === wanted);
  if (!row) return majors.summary;
  const fr = row.fundingRate != null ? `${(row.fundingRate * 100).toFixed(4)}%` : "n/a";
  const oi =
    row.openInterestUsd != null
      ? `$${Math.round(row.openInterestUsd).toLocaleString("en-US")}`
      : row.openInterest != null
        ? String(row.openInterest)
        : "n/a";
  return `Coinalyze ${row.asset} (${majors.freshness}): funding=${fr}, open interest≈${oi}. Advisory only. No live trading.`;
}
