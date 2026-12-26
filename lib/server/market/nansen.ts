/**
 * Nansen API v1 — smart-money / token intelligence (read-only).
 * Docs: https://docs.nansen.ai/
 * Uses lowercase `apikey` header (Bearer is rejected). Never call /api/v1/trade/* from SyNexus.
 * Solana-primary when chain filters apply.
 */
import { cacheGetJson, cacheSetJson, dedupeInFlight, fetchWithRetry, getProviderBreaker } from "./httpUtil.js";

export const DEFAULT_NANSEN_API_URL = "https://api.nansen.ai";
const CACHE_TTL_MS = 45_000;
const CREDITS_COOLDOWN_MS = 15 * 60_000;

export type NansenBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED" | "RESTRICTED";
  provider: "nansen";
  address?: string;
  summary: string;
  creditsUsed: string | null;
  liveTrading: false;
};

/**
 * Nansen is DISABLED for now (owner decision, 2026-12-18). While true: no Nansen key is read,
 * no request is sent, and every brief reports NOT_CONFIGURED. Re-enable only with owner approval.
 */
export const NANSEN_DISABLED = true;

let nansenCreditsCoolUntil = 0;

function apiKey(env: Record<string, string | undefined>): string | null {
  if (NANSEN_DISABLED) return null;
  const key = (env.NANSEN_API_KEY || "").trim();
  return key.length > 8 && key !== "[SENSITIVE]" ? key : null;
}

export function nansenApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.NANSEN_API_URL || DEFAULT_NANSEN_API_URL).trim().replace(/\/$/, "");
  if (!raw.startsWith("https://")) return DEFAULT_NANSEN_API_URL;
  return raw;
}

export function nansenConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(apiKey(env));
}

function isInsufficientCredits(status: number, json: unknown, error?: string): boolean {
  if (status !== 403 && status !== 402) return false;
  const blob = `${error || ""} ${typeof json === "object" && json ? JSON.stringify(json) : ""}`.toLowerCase();
  return /insufficient[_ ]credits|credit/.test(blob);
}

function creditsRestrictedBrief(extra?: string): NansenBrief {
  return {
    ok: false,
    freshness: "RESTRICTED",
    provider: "nansen",
    address: extra,
    summary:
      "Nansen: RESTRICTED — API key authenticates but plan has insufficient credits (HTTP 403 insufficient_credits). Do not invent smart-money data. Owner: top up credits at https://app.nansen.ai → API / Billing (no auto-upgrade).",
    creditsUsed: "0",
    liveTrading: false,
  };
}

export function nansenQuotaSnapshot() {
  return getProviderBreaker("nansen").snapshot();
}

async function nansenPost(
  path: string,
  body: Record<string, unknown>,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{
  ok: boolean;
  status: number;
  json: unknown;
  credits: string | null;
  error?: string;
  insufficientCredits?: boolean;
}> {
  const key = apiKey(env);
  if (!key) return { ok: false, status: 0, json: null, credits: null, error: "not_configured" };
  const breaker = getProviderBreaker("nansen");
  if (fetchImpl === fetch && (breaker.isOpen() || Date.now() < nansenCreditsCoolUntil)) {
    return {
      ok: false,
      status: 403,
      json: { code: "insufficient_credits" },
      credits: "0",
      error: `credits_cooldown (${breaker.remainingCooldownSec()}s)`,
      insufficientCredits: true,
    };
  }
  const url = `${nansenApiBase(env)}${path.startsWith("/") ? path : `/${path}`}`;
  const dedupeKey = `nansen:${path}:${JSON.stringify(body)}`;
  const run = async () => {
    try {
      const res = await fetchWithRetry(
        url,
        {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json",
            apikey: key,
          },
          body: JSON.stringify(body),
          timeoutMs: 20_000,
          retries: 0,
          retryOn: [408, 425, 500, 502, 503, 504],
        },
        fetchImpl,
      );
      const credits = res.headers.get("x-nansen-credits-used");
      const json = await res.json().catch(() => null);
      const insufficientCredits = isInsufficientCredits(res.status, json);
      if (insufficientCredits && fetchImpl === fetch) {
        nansenCreditsCoolUntil = Date.now() + CREDITS_COOLDOWN_MS;
        breaker.recordQuotaOrRestricted(res.status, "insufficient_credits", CREDITS_COOLDOWN_MS);
      } else if (res.ok && fetchImpl === fetch) {
        breaker.recordSuccess(res.status);
      } else if (fetchImpl === fetch) {
        breaker.recordFailure(res.status, `HTTP ${res.status}`, 3, 60_000);
      }
      return { ok: res.ok, status: res.status, json, credits, insufficientCredits };
    } catch (err) {
      if (fetchImpl === fetch) breaker.recordFailure(0, err instanceof Error ? err.message : "error", 3, 60_000);
      return { ok: false, status: 0, json: null, credits: null, error: err instanceof Error ? err.message : "error" };
    }
  };
  return fetchImpl === fetch ? dedupeInFlight(dedupeKey, run) : run();
}

/** Low-cost Solana token screener sample for connectivity + smart-money context. */
export async function fetchNansenSolanaScreenerBrief(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<NansenBrief> {
  if (!nansenConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "nansen",
      summary: "Nansen: NOT_CONFIGURED — NANSEN_API_KEY absent locally. Do not invent smart-money data.",
      creditsUsed: null,
      liveTrading: false,
    };
  }
  const cacheKey = "nansen:screener:solana:24h";
  const cached = cacheGetJson<NansenBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  const result = await nansenPost(
    "/api/v1/token-screener",
    {
      chains: ["solana"],
      timeframe: "24h",
      pagination: { page: 1, per_page: 3 },
    },
    env,
    fetchImpl,
  );
  if (!result.ok) {
    if (result.insufficientCredits) return creditsRestrictedBrief();
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "nansen",
      summary: `Nansen: UNAVAILABLE — HTTP ${result.status || "n/a"} ${result.error || ""}. Do not invent smart-money rankings.`.trim(),
      creditsUsed: result.credits,
      liveTrading: false,
    };
  }
  const rows =
    result.json && typeof result.json === "object" && Array.isArray((result.json as { data?: unknown }).data)
      ? ((result.json as { data: Array<Record<string, unknown>> }).data)
      : [];
  const bits = rows.slice(0, 3).map((row, i) => {
    const sym = String(row.symbol || row.token_symbol || row.name || `row${i + 1}`);
    const addr = String(row.token_address || row.address || "");
    return `${sym}${addr ? `(${addr.slice(0, 6)}…)` : ""}`;
  });
  const brief: NansenBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "nansen",
    summary: [
      "[LIVE] Nansen Solana token screener (24h sample).",
      bits.length ? `top=${bits.join(",")}` : "top=empty",
      result.credits ? `creditsUsed=${result.credits}` : "creditsUsed=n/a",
      "Read-only. No Nansen trading endpoints. No live trading.",
    ].join(" "),
    creditsUsed: result.credits,
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief);
  return brief;
}

/** Token God Mode — token information for a Solana mint when keyed. */
export async function fetchNansenTokenBrief(
  mint: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<NansenBrief> {
  const address = mint.trim();
  if (!nansenConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "nansen",
      address,
      summary: "Nansen: NOT_CONFIGURED — NANSEN_API_KEY absent. Do not invent token intelligence.",
      creditsUsed: null,
      liveTrading: false,
    };
  }
  if (!address) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "nansen",
      summary: "Nansen: UNAVAILABLE — empty address.",
      creditsUsed: null,
      liveTrading: false,
    };
  }
  const cacheKey = `nansen:tgm:solana:${address}`;
  const cached = cacheGetJson<NansenBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  // Official TGM token-information timeframes: 5m|1h|6h|12h|1d|7d (not 24h).
  const result = await nansenPost(
    "/api/v1/tgm/token-information",
    { chain: "solana", token_address: address, timeframe: "1d" },
    env,
    fetchImpl,
  );
  if (!result.ok) {
    if (result.insufficientCredits) return { ...creditsRestrictedBrief(address), address };
    // Fall back to screener connectivity note rather than inventing.
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "nansen",
      address,
      summary: `Nansen token-information UNAVAILABLE for ${address} (HTTP ${result.status || "n/a"}). Do not invent holders/flows.`,
      creditsUsed: result.credits,
      liveTrading: false,
    };
  }
  const data =
    result.json && typeof result.json === "object"
      ? ((result.json as { data?: Record<string, unknown> }).data || (result.json as Record<string, unknown>))
      : {};
  const brief: NansenBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "nansen",
    address,
    summary: [
      `[LIVE] Nansen TGM token-information for ${address}.`,
      `keys=${Object.keys(data).slice(0, 8).join(",") || "n/a"}`,
      result.credits ? `creditsUsed=${result.credits}` : "creditsUsed=n/a",
      "Snapshot only. No live trading.",
    ].join(" "),
    creditsUsed: result.credits,
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief);
  return brief;
}

/** TGM who-bought-sold — net buyers sample (read-only smart-money context). */
export async function fetchNansenWhoBoughtSoldBrief(
  mint: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<NansenBrief> {
  const address = mint.trim();
  if (!nansenConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "nansen",
      address,
      summary: "Nansen: NOT_CONFIGURED — NANSEN_API_KEY absent. Do not invent who-bought/sold flows.",
      creditsUsed: null,
      liveTrading: false,
    };
  }
  if (!address) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "nansen",
      summary: "Nansen: UNAVAILABLE — empty address for who-bought-sold.",
      creditsUsed: null,
      liveTrading: false,
    };
  }
  const cacheKey = `nansen:wbs:solana:${address}`;
  const cached = cacheGetJson<NansenBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  const result = await nansenPost(
    "/api/v1/tgm/who-bought-sold",
    {
      chain: "solana",
      token_address: address,
      buy_or_sell: "BUY",
      pagination: { page: 1, per_page: 5 },
    },
    env,
    fetchImpl,
  );
  if (!result.ok) {
    if (result.insufficientCredits) return { ...creditsRestrictedBrief(address), address };
    const detail =
      result.json && typeof result.json === "object"
        ? String(
            (result.json as { message?: string; detail?: string }).message ||
              (result.json as { detail?: string }).detail ||
              "",
          )
        : "";
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "nansen",
      address,
      summary: `Nansen who-bought-sold UNAVAILABLE for ${address} (HTTP ${result.status || "n/a"}${detail ? `: ${detail.slice(0, 120)}` : ""}). Do not invent smart-money flows.`,
      creditsUsed: result.credits,
      liveTrading: false,
    };
  }
  const rows =
    result.json && typeof result.json === "object" && Array.isArray((result.json as { data?: unknown }).data)
      ? ((result.json as { data: Array<Record<string, unknown>> }).data)
      : [];
  const bits = rows.slice(0, 3).map((row, i) => {
    const label = String(row.address_label || row.address || `addr${i + 1}`);
    const net = typeof row.net_volume_usd === "number" ? `$${Math.round(row.net_volume_usd)}` : "n/a";
    return `${label.slice(0, 28)} net≈${net}`;
  });
  const brief: NansenBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "nansen",
    address,
    summary: [
      `[LIVE] Nansen TGM who-bought-sold (BUY) for ${address}.`,
      bits.length ? `top=${bits.join(" · ")}` : "top=empty",
      result.credits ? `creditsUsed=${result.credits}` : "creditsUsed=n/a",
      "Smart-money context only. No live trading.",
    ].join(" "),
    creditsUsed: result.credits,
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief);
  return brief;
}
