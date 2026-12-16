/**
 * Alternative.me Crypto Fear & Greed Index — public free endpoint.
 * Mood context only. Never a trade signal or fabricated score.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 300_000;
const URL = "https://api.alternative.me/fng/?limit=1&format=json";

export type FearGreedBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  provider: "alternative.me";
  value: number | null;
  classification: string | null;
  asOf: string | null;
  summary: string;
  liveTrading: false;
};

export async function fetchFearGreedBrief(
  fetchImpl: typeof fetch = fetch,
): Promise<FearGreedBrief> {
  const key = "altme:fear-greed:latest";
  const cached = cacheGetJson<FearGreedBrief>(key);
  if (cached) return { ...cached, freshness: "CACHED" };

  try {
    const res = await fetchWithRetry(
      URL,
      { method: "GET", headers: { accept: "application/json" }, timeoutMs: 8_000, retries: 1 },
      fetchImpl,
    );
    if (!res.ok) {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "alternative.me",
        value: null,
        classification: null,
        asOf: null,
        summary: `Fear & Greed: UNAVAILABLE (HTTP ${res.status}). Do not invent sentiment.`,
        liveTrading: false,
      };
    }
    const json = (await res.json()) as {
      data?: Array<{ value?: string; value_classification?: string; timestamp?: string }>;
    };
    const row = Array.isArray(json.data) ? json.data[0] : null;
    const value = row?.value != null ? Number(row.value) : NaN;
    if (!Number.isFinite(value)) {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "alternative.me",
        value: null,
        classification: null,
        asOf: null,
        summary: "Fear & Greed: UNAVAILABLE (empty payload). Do not invent sentiment.",
        liveTrading: false,
      };
    }
    const ts = row?.timestamp ? Number(row.timestamp) * 1000 : NaN;
    const asOf = Number.isFinite(ts) ? new Date(ts).toISOString() : null;
    const brief: FearGreedBrief = {
      ok: true,
      freshness: "LIVE",
      provider: "alternative.me",
      value,
      classification: row?.value_classification || null,
      asOf,
      summary: `Fear & Greed LIVE: ${value}${row?.value_classification ? ` (${row.value_classification})` : ""}${
        asOf ? ` as of ${asOf}` : ""
      }. Mood context only — not a buy/sell signal.`,
      liveTrading: false,
    };
    cacheSetJson(key, brief, CACHE_TTL_MS);
    return brief;
  } catch (err) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "alternative.me",
      value: null,
      classification: null,
      asOf: null,
      summary: `Fear & Greed: UNAVAILABLE (${err instanceof Error ? err.message : "error"}). Do not invent sentiment.`,
      liveTrading: false,
    };
  }
}
