/**
 * FluxRPC — Solana JSON-RPC (server-side only).
 * Docs: https://fluxrpc.com/docs
 * FLUX_RPC_URL may be a full endpoint (with or without ?key=).
 * FLUX_SHIELD_KEY is for browser-safe rate-limited keys — SyNexus keeps Flux on the server
 * and does not ship shield keys into the Vite bundle.
 * Read-only health/slot probes. No signing. No live trading.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

const CACHE_TTL_MS = 8_000;

export type FluxHealth = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
  slot: number | null;
  summary: string;
  liveTrading: false;
};

function isPlaceholder(value: string): boolean {
  return !value || value === "[SENSITIVE]" || value.startsWith("[SENSITIVE]");
}

function bareFluxKey(env: Record<string, string | undefined>): string | null {
  const alias = (env.FLUX_API_KEY || "").trim();
  if (isPlaceholder(alias) || alias.startsWith("https://") || alias.length <= 6) return null;
  return alias;
}

/**
 * Official FluxRPC auth (https://fluxrpc.com/docs/getting-started):
 * API key is sent as query `?key=` or as the Authorization header.
 * Documented HTTP hosts: https://cdn.fluxrpc.com, https://eu.fluxrpc.com, https://us.fluxrpc.com.
 */
export function fluxRpcEndpoint(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.FLUX_RPC_URL || "").trim();
  const alias = (env.FLUX_API_KEY || "").trim();
  const key = bareFluxKey(env);

  if (!isPlaceholder(raw) && raw.startsWith("https://")) {
    if (/[?&]key=/.test(raw) || !key) return raw;
    return `${raw}${raw.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`;
  }
  // Bare documented host without a scheme still needs HTTPS plus the API key.
  if (!isPlaceholder(raw) && /^(cdn|eu|us|tok)\.fluxrpc\.com\/?$/.test(raw)) {
    const host = `https://${raw.replace(/\/$/, "")}`;
    return key ? `${host}?key=${encodeURIComponent(key)}` : host;
  }

  if (!isPlaceholder(alias) && alias.startsWith("https://")) return alias;
  if (key) return `https://eu.fluxrpc.com?key=${encodeURIComponent(key)}`;
  return null;
}

export function fluxAuthHeaders(env: Record<string, string | undefined> = process.env): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json",
  };
  const key = bareFluxKey(env);
  // Docs: Authorization header is the raw API key, not a Bearer scheme.
  if (key) headers.Authorization = key;
  return headers;
}

export function fluxConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(fluxRpcEndpoint(env));
}

function shieldKeyOf(env: Record<string, string | undefined>): string | null {
  let key = (env.FLUX_SHIELD_KEY || "").trim();
  if (isPlaceholder(key) || key.length <= 6) return null;
  // Docs: Shield key must be the key alone. If a full shield URL was pasted, recover the query key.
  if (key.startsWith("https://")) {
    try {
      const embedded = new URL(key).searchParams.get("key") || "";
      if (!embedded) return null;
      key = embedded;
    } catch {
      return null;
    }
  }
  if (key.includes("://") || /\s/.test(key) || key.includes("key=")) return null;
  return key;
}

/** Shield keys authenticate HTTP only: https://cdn.shield.fluxrpc.com?key=<Shield-Key> */
export function fluxShieldEndpoint(env: Record<string, string | undefined> = process.env): string | null {
  const key = shieldKeyOf(env);
  if (!key) return null;
  return `https://cdn.shield.fluxrpc.com?key=${encodeURIComponent(key)}`;
}

export function fluxShieldConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(fluxShieldEndpoint(env));
}

/**
 * WebSocket uses the account API key, never the Shield key.
 * Documented host: wss://ws.eu.fluxrpc.com?key=<API-Key>
 */
export function fluxWebsocketUrl(env: Record<string, string | undefined> = process.env): string | null {
  const raw = (env.FLUX_WEBSOCKET_URL || "").trim();
  const key = bareFluxKey(env);
  if (!isPlaceholder(raw) && (raw.startsWith("wss://") || raw.startsWith("https://"))) {
    const normalized = raw.startsWith("https://") ? `wss://${raw.slice("https://".length)}` : raw;
    if (/[?&]key=/.test(normalized) || !key) return normalized;
    return `${normalized}${normalized.includes("?") ? "&" : "?"}key=${encodeURIComponent(key)}`;
  }
  if (key) return `wss://ws.eu.fluxrpc.com?key=${encodeURIComponent(key)}`;
  return null;
}

export async function probeFluxHealth(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<FluxHealth> {
  const endpoint = fluxRpcEndpoint(env);
  if (!endpoint) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      slot: null,
      summary: "FluxRPC: NOT_CONFIGURED — FLUX_RPC_URL absent or still a Vercel placeholder locally.",
      liveTrading: false,
    };
  }
  const cacheKey = `flux:getSlot:${endpoint.split("?")[0]}`;
  const cached = cacheGetJson<FluxHealth>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  try {
    const res = await fetchWithRetry(
      endpoint,
      {
        method: "POST",
        headers: fluxAuthHeaders(env),
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] }),
        timeoutMs: 12_000,
        retries: 2,
      },
      fetchImpl,
    );
    const body = (await res.json()) as { result?: number; error?: { message?: string } };
    if (!res.ok || body.error || typeof body.result !== "number") {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        slot: null,
        summary: `FluxRPC: UNAVAILABLE — ${body.error?.message || `HTTP ${res.status}`}.`,
        liveTrading: false,
      };
    }
    const out: FluxHealth = {
      ok: true,
      freshness: "LIVE",
      slot: body.result,
      summary: `[LIVE] FluxRPC Solana getSlot=${body.result}. Server-side only. No live trading.`,
      liveTrading: false,
    };
    cacheSetJson(cacheKey, out);
    return out;
  } catch (err) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      slot: null,
      summary: `FluxRPC: UNAVAILABLE — ${err instanceof Error ? err.message : "error"}.`,
      liveTrading: false,
    };
  }
}
