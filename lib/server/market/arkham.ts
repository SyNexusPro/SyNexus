/**
 * Arkham Intelligence API — entity/address/token labels (server-only).
 * Env: ARKHAM_API_KEY, ARKHAM_API_URL (default https://api.arkm.com).
 * Auth header: API-Key. Advisory only. Never invent labels. Never trades.
 * Docs: https://arkm.com/api/docs
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 60_000;
const RATE_LIMIT_COOLDOWN_MS = 120_000;
export const DEFAULT_ARKHAM_API_URL = "https://api.arkm.com";
let arkhamCoolUntil = 0;

export type ArkhamBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED" | "RESTRICTED";
  provider: "arkham";
  query: string;
  summary: string;
  liveTrading: false;
};

function apiKey(env: Record<string, string | undefined>): string | null {
  const key = (env.ARKHAM_API_KEY || "").trim();
  return key.length > 8 && key !== "[SENSITIVE]" ? key : null;
}

export function arkhamApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.ARKHAM_API_URL || DEFAULT_ARKHAM_API_URL).trim().replace(/\/$/, "");
  if (!raw.startsWith("https://")) return DEFAULT_ARKHAM_API_URL;
  try {
    const host = new URL(raw).hostname;
    if (host !== "api.arkm.com" && host !== "api.arkhamintelligence.com") return DEFAULT_ARKHAM_API_URL;
  } catch {
    return DEFAULT_ARKHAM_API_URL;
  }
  return raw;
}

export function arkhamConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(apiKey(env));
}

function looksEvm(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address.trim());
}

function looksSolana(address: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address.trim());
}

async function arkhamGet(
  pathAndQuery: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ ok: boolean; status: number; json: unknown; error?: string }> {
  const key = apiKey(env);
  if (!key) return { ok: false, status: 0, json: null, error: "not_configured" };
  if (fetchImpl === fetch && Date.now() < arkhamCoolUntil) {
    return { ok: false, status: 429, json: null, error: "rate_limit_cooldown" };
  }
  const url = `${arkhamApiBase(env)}${pathAndQuery.startsWith("/") ? pathAndQuery : `/${pathAndQuery}`}`;
  try {
    const res = await fetchWithRetry(
      url,
      {
        method: "GET",
        headers: {
          accept: "application/json",
          "API-Key": key,
          "user-agent": "SyNexusTitan/1.0 (+https://synexus.pro; intelligence)",
        },
        timeoutMs: 12_000,
        retries: 1,
        retryOn: [408, 425, 500, 502, 503, 504],
      },
      fetchImpl,
    );
    if (res.status === 429 && fetchImpl === fetch) {
      arkhamCoolUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
    }
    const json = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, json };
  } catch (err) {
    return { ok: false, status: 0, json: null, error: err instanceof Error ? err.message : "error" };
  }
}

function summarizeAddressIntel(address: string, json: unknown): string {
  const row = json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  if (!row) return `Arkham address intel empty for ${address}.`;
  const entity =
    row.arkhamEntity && typeof row.arkhamEntity === "object"
      ? (row.arkhamEntity as Record<string, unknown>)
      : null;
  const label =
    row.arkhamLabel && typeof row.arkhamLabel === "object"
      ? (row.arkhamLabel as Record<string, unknown>)
      : null;
  const entityName = typeof entity?.name === "string" ? entity.name : null;
  const entityType = typeof entity?.type === "string" ? entity.type : null;
  const labelName = typeof label?.name === "string" ? label.name : null;
  const chain = typeof row.chain === "string" ? row.chain : null;
  const isContract = row.contract === true;
  const bits = [
    entityName ? `entity=${entityName}` : null,
    entityType ? `type=${entityType}` : null,
    labelName ? `label=${labelName}` : null,
    chain ? `chain=${chain}` : null,
    `contract=${isContract ? "yes" : "no"}`,
  ].filter(Boolean);
  return `[LIVE] Arkham address ${address}: ${bits.join(" · ") || "no curated label"}. Attribution context only — not a buy/sell signal. No live trading.`;
}

function summarizeSearch(query: string, json: unknown): string {
  const root = json && typeof json === "object" ? (json as Record<string, unknown>) : null;
  if (!root) return `Arkham search empty for q=${query}.`;
  const entities = Array.isArray(root.arkhamEntities) ? root.arkhamEntities : [];
  const addresses = Array.isArray(root.arkhamAddresses) ? root.arkhamAddresses : [];
  const tokens = Array.isArray(root.tokens) ? root.tokens : [];
  const entityBits = entities.slice(0, 3).map((e) => {
    const rec = e && typeof e === "object" ? (e as Record<string, unknown>) : {};
    return `${rec.name || rec.id || "entity"}${rec.type ? `(${rec.type})` : ""}`;
  });
  const addrBits = addresses.slice(0, 2).map((a) => {
    const rec = a && typeof a === "object" ? (a as Record<string, unknown>) : {};
    const label =
      rec.arkhamLabel && typeof rec.arkhamLabel === "object"
        ? (rec.arkhamLabel as Record<string, unknown>).name
        : null;
    return `${String(rec.address || "").slice(0, 10)}…${label ? `:${label}` : ""}`;
  });
  const tokenBits = tokens.slice(0, 2).map((t) => {
    const rec = t && typeof t === "object" ? (t as Record<string, unknown>) : {};
    return `${rec.symbol || rec.name || "token"}`;
  });
  return [
    `[LIVE] Arkham search q=${query}.`,
    entityBits.length ? `entities=${entityBits.join(",")}` : "entities=none",
    addrBits.length ? `addresses=${addrBits.join(",")}` : "addresses=none",
    tokenBits.length ? `tokens=${tokenBits.join(",")}` : "tokens=none",
    "Read-only attribution. No live trading.",
  ].join(" ");
}

function classifyFailure(status: number, query: string, error?: string): ArkhamBrief {
  if (status === 401 || status === 403) {
    return {
      ok: false,
      freshness: "RESTRICTED",
      provider: "arkham",
      query,
      summary: `Arkham: RESTRICTED (HTTP ${status}). Plan or key may lack access. Do not invent entity labels.`,
      liveTrading: false,
    };
  }
  if (status === 429) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "arkham",
      query,
      summary: "Arkham: UNAVAILABLE (rate limited). Do not invent entity labels.",
      liveTrading: false,
    };
  }
  return {
    ok: false,
    freshness: "UNAVAILABLE",
    provider: "arkham",
    query,
    summary: `Arkham: UNAVAILABLE (HTTP ${status || "n/a"}${error ? `: ${error.slice(0, 80)}` : ""}). Do not invent entity labels.`,
    liveTrading: false,
  };
}

/** Address attribution / labels. */
export async function fetchArkhamAddressBrief(
  address: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
  chainHint?: string,
): Promise<ArkhamBrief> {
  const addr = address.trim();
  if (!arkhamConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "arkham",
      query: addr,
      summary: "Arkham: NOT_CONFIGURED (set ARKHAM_API_KEY). Do not invent entity labels.",
      liveTrading: false,
    };
  }
  if (!addr || (!looksEvm(addr) && !looksSolana(addr))) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "arkham",
      query: addr,
      summary: "Arkham: UNAVAILABLE — address must be EVM 0x… or Solana base58.",
      liveTrading: false,
    };
  }
  const cacheKey = `arkham:addr:${chainHint || "auto"}:${addr}`;
  const cached = cacheGetJson<ArkhamBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  const chain =
    chainHint?.trim() ||
    (looksEvm(addr) ? "ethereum" : looksSolana(addr) ? "solana" : undefined);
  const qs = chain ? `?chain=${encodeURIComponent(chain)}` : "";
  const result = await arkhamGet(`/intelligence/address/${encodeURIComponent(addr)}${qs}`, env, fetchImpl);
  if (!result.ok) return classifyFailure(result.status, addr, result.error);

  const brief: ArkhamBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "arkham",
    query: addr,
    summary: summarizeAddressIntel(addr, result.json),
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief);
  return brief;
}

/** Full-text search across entities / addresses / tokens. */
export async function fetchArkhamSearchBrief(
  query: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<ArkhamBrief> {
  const q = query.trim().slice(0, 80);
  if (!arkhamConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "arkham",
      query: q,
      summary: "Arkham: NOT_CONFIGURED (set ARKHAM_API_KEY). Do not invent entity labels.",
      liveTrading: false,
    };
  }
  if (q.length < 2) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "arkham",
      query: q,
      summary: "Arkham: UNAVAILABLE — search query too short.",
      liveTrading: false,
    };
  }
  const cacheKey = `arkham:search:${q.toLowerCase()}`;
  const cached = cacheGetJson<ArkhamBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  const params = new URLSearchParams({
    context: "general",
    query: q,
    arkhamEntities: "5",
    arkhamAddresses: "3",
    tokens: "3",
    pools: "2",
    services: "3",
  });
  const result = await arkhamGet(`/intelligence/search?${params.toString()}`, env, fetchImpl);
  if (!result.ok) return classifyFailure(result.status, q, result.error);

  const brief: ArkhamBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "arkham",
    query: q,
    summary: summarizeSearch(q, result.json),
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief);
  return brief;
}

/** Token intelligence by chain + address. */
export async function fetchArkhamTokenBrief(
  chain: string,
  address: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<ArkhamBrief> {
  const c = chain.trim().toLowerCase() || "solana";
  const addr = address.trim();
  if (!arkhamConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "arkham",
      query: `${c}:${addr}`,
      summary: "Arkham: NOT_CONFIGURED (set ARKHAM_API_KEY). Do not invent token intel.",
      liveTrading: false,
    };
  }
  const cacheKey = `arkham:token:${c}:${addr}`;
  const cached = cacheGetJson<ArkhamBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  const result = await arkhamGet(
    `/intelligence/token/${encodeURIComponent(c)}/${encodeURIComponent(addr)}`,
    env,
    fetchImpl,
  );
  if (!result.ok) return classifyFailure(result.status, `${c}:${addr}`, result.error);
  const row = result.json && typeof result.json === "object" ? (result.json as Record<string, unknown>) : {};
  const brief: ArkhamBrief = {
    ok: true,
    freshness: "LIVE",
    provider: "arkham",
    query: `${c}:${addr}`,
    summary: `[LIVE] Arkham token ${row.symbol || "?"} (${row.name || "n/a"}) on ${c} ${addr}. Snapshot only. No live trading.`,
    liveTrading: false,
  };
  cacheSetJson(cacheKey, brief);
  return brief;
}

/** Connectivity probe — cheap search. */
export async function fetchArkhamProbeBrief(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<ArkhamBrief> {
  return fetchArkhamSearchBrief("binance", env, fetchImpl);
}
