/**
 * Nansen API v1 — smart-money / token intelligence (read-only).
 * Docs: https://docs.nansen.ai/
 * Uses apikey header. Never call /api/v1/trade/* from SyNexus.
 * Solana-primary when chain filters apply.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

export const DEFAULT_NANSEN_API_URL = "https://api.nansen.ai";
const CACHE_TTL_MS = 45_000;

export type NansenBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
  provider: "nansen";
  address?: string;
  summary: string;
  creditsUsed: string | null;
  liveTrading: false;
};

function apiKey(env: Record<string, string | undefined>): string | null {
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

async function nansenPost(
  path: string,
  body: Record<string, unknown>,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; status: number; json: unknown; credits: string | null; error?: string }> {
  const key = apiKey(env);
  if (!key) return { ok: false, status: 0, json: null, credits: null, error: "not_configured" };
  const url = `${nansenApiBase(env)}${path.startsWith("/") ? path : `/${path}`}`;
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
        retries: 1,
      },
      fetchImpl,
    );
    const credits = res.headers.get("x-nansen-credits-used");
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json, credits };
  } catch (err) {
    return { ok: false, status: 0, json: null, credits: null, error: err instanceof Error ? err.message : "error" };
  }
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
  const cacheKey = `nansen:tgm:${address}`;
  const cached = cacheGetJson<NansenBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  const result = await nansenPost(
    "/api/v1/tgm/token-information",
    { chain: "solana", token_address: address, timeframe: "24h" },
    env,
    fetchImpl,
  );
  if (!result.ok) {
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
