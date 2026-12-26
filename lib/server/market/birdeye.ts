/**
 * Birdeye market overlays — CU-aware, cached, Solana-primary.
 * Prefer cheap /defi/price over heavy token_overview.
 * Never fabricates prices. No live trading.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const PRICE_TTL_MS = 20_000;
const FAIL_TTL_MS = 60_000;

export type BirdeyePrice = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED" | "QUOTA";
  priceUsd: number | null;
  summary: string;
};

let quotaTrippedUntil = 0;

function keyOf(env: Record<string, string | undefined>): string | null {
  const key = (env.BIRDEYE_API_KEY || env.VITE_BIRDEYE_API_KEY || "").trim();
  return key.length > 8 && key !== "[SENSITIVE]" ? key : null;
}

export function birdeyeConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(keyOf(env));
}

export function birdeyeQuotaCooling(): boolean {
  return Date.now() < quotaTrippedUntil;
}

function tripQuota(sec = 120): void {
  quotaTrippedUntil = Date.now() + sec * 1000;
}

/** Low-CU price probe. Uses cache and skips calls while quota is cooling. */
export async function fetchBirdeyePriceUsd(
  mint: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<BirdeyePrice> {
  const address = mint.trim();
  const key = keyOf(env);
  if (!key) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      priceUsd: null,
      summary: "Birdeye: NOT_CONFIGURED.",
    };
  }
  if (!address) {
    return { ok: false, freshness: "UNAVAILABLE", priceUsd: null, summary: "Birdeye: empty mint." };
  }
  if (birdeyeQuotaCooling()) {
    return {
      ok: false,
      freshness: "QUOTA",
      priceUsd: null,
      summary: "Birdeye: QUOTA cooling — skipped to conserve compute units.",
    };
  }

  const cacheKey = `birdeye:price:solana:${address}`;
  const liveFetch = fetchImpl === fetch;
  const cached = liveFetch ? cacheGetJson<BirdeyePrice>(cacheKey, PRICE_TTL_MS) : null;
  if (cached) return { ...cached, freshness: "CACHED" };
  const failCached = liveFetch ? cacheGetJson<BirdeyePrice>(`birdeye:fail:solana:${address}`, FAIL_TTL_MS) : null;
  if (failCached) return failCached;

  try {
    const base = (env.BIRDEYE_API_URL || "https://public-api.birdeye.so").trim().replace(/\/$/, "");
    const host = base.startsWith("https://") ? base : "https://public-api.birdeye.so";
    const res = await fetchWithRetry(
      `${host}/defi/price?address=${encodeURIComponent(address)}`,
      {
        headers: {
          accept: "application/json",
          "X-API-KEY": key,
          "x-chain": "solana",
        },
        timeoutMs: 12_000,
        retries: 1,
      },
      fetchImpl,
    );
    const text = await res.text();
    if (!res.ok) {
      if (/compute units|usage limit/i.test(text) || res.status === 429) {
        tripQuota(180);
        const quota: BirdeyePrice = {
          ok: false,
          freshness: "QUOTA",
          priceUsd: null,
          summary: "Birdeye: QUOTA — compute units / rate limited. Using other providers.",
        };
        if (liveFetch) cacheSetJson(`birdeye:fail:solana:${address}`, quota);
        return quota;
      }
      const fail: BirdeyePrice = {
        ok: false,
        freshness: "UNAVAILABLE",
        priceUsd: null,
        summary: `Birdeye: UNAVAILABLE — HTTP ${res.status}.`,
      };
      if (liveFetch) cacheSetJson(`birdeye:fail:solana:${address}`, fail);
      return fail;
    }
    const body = JSON.parse(text) as { data?: { value?: number; price?: number }; success?: boolean };
    const price =
      typeof body.data?.value === "number"
        ? body.data.value
        : typeof body.data?.price === "number"
          ? body.data.price
          : null;
    if (price == null || !Number.isFinite(price)) {
      const fail: BirdeyePrice = {
        ok: false,
        freshness: "UNAVAILABLE",
        priceUsd: null,
        summary: "Birdeye: UNAVAILABLE — no price field.",
      };
      if (liveFetch) cacheSetJson(`birdeye:fail:solana:${address}`, fail);
      return fail;
    }
    const out: BirdeyePrice = {
      ok: true,
      freshness: "LIVE",
      priceUsd: price,
      summary: `[LIVE] Birdeye priceUsd=${price}`,
    };
    if (liveFetch) cacheSetJson(cacheKey, out);
    return out;
  } catch (err) {
    const fail: BirdeyePrice = {
      ok: false,
      freshness: "UNAVAILABLE",
      priceUsd: null,
      summary: `Birdeye: UNAVAILABLE — ${err instanceof Error ? err.message : "error"}.`,
    };
    if (liveFetch) cacheSetJson(`birdeye:fail:solana:${address}`, fail);
    return fail;
  }
}
