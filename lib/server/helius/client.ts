/**
 * Server-only Helius connection. The API key stays in this module.
 * Browser wallets keep their own public RPC and never import this file.
 *
 * Helius is DISABLED for now (owner decision, 2026-12-17). While disabled: no Helius key
 * is read, no Helius endpoint or websocket is built, and nothing is sent to Helius.
 * Solana reads use the existing Flux / Alchemy / public RPC fallback chain.
 * Re-enable only with explicit owner approval.
 */
export const HELIUS_DISABLED = true;

import type { HeraIntelEnv } from "../hera/partnerAuth.js";
import { cacheGetJson, cacheSetJson, dedupeInFlight, getProviderBreaker } from "../market/httpUtil.js";
import { fluxAuthHeaders, fluxRpcEndpoint } from "../market/fluxRpc.js";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type HeliusProbe = {
  configured: boolean;
  ok: boolean;
  slot: number | null;
  reason: "ready" | "not_configured" | "unreachable" | "quota_fallback";
  source: "helius" | "fallback" | "cache" | "none";
};

export type HeliusSignature = {
  signature: string;
  slot: number | null;
  failed: boolean;
  blockTime: number | null;
};

export type HeliusWalletToken = {
  mint: string;
  amount: string;
  decimals: number | null;
};

export type HeliusWallet = {
  ok: boolean;
  lamports: number | null;
  tokens: HeliusWalletToken[];
};

export type HeliusNewToken = {
  mint: string;
  symbol: string | null;
  name: string | null;
};

type FetchLike = typeof fetch;

function keyFrom(env: HeraIntelEnv): string {
  if (HELIUS_DISABLED) return "";
  const key = env.HELIUS_API_KEY;
  return typeof key === "string" ? key.trim() : "";
}

export function heliusConfigured(env: HeraIntelEnv): boolean {
  return keyFrom(env).length > 0;
}

export function redactHelius(text: string, env?: HeraIntelEnv): string {
  const key = env ? keyFrom(env) : "";
  let out = text.replace(/api-key=[^&\s"'<>]+/gi, "api-key=redacted");
  out = out.replace(/api_key=[^&\s"'<>]+/gi, "api_key=redacted");
  if (key.length > 0) out = out.split(key).join("redacted");
  if (env) {
    const shyftKey = typeof env.SHYFT_API_KEY === "string" ? env.SHYFT_API_KEY.trim() : "";
    if (shyftKey.length >= 8) out = out.split(shyftKey).join("redacted");
  }
  return out;
}

export function isSolanaAddress(value: string): boolean {
  return BASE58.test(value);
}

/** HTTP RPC for server calls. Never send this string to a browser. */
export function heliusHttpEndpoint(env: HeraIntelEnv): string | null {
  if (HELIUS_DISABLED) return null;
  const explicit = typeof env.HELIUS_RPC_URL === "string" ? env.HELIUS_RPC_URL.trim() : "";
  if (explicit.startsWith("https://") && /helius/i.test(explicit)) return explicit;
  const key = keyFrom(env);
  if (!key) return null;
  return `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`;
}

/** Dev-server websocket. Production browsers do not open this socket. */
export function heliusWsEndpoint(env: HeraIntelEnv): string | null {
  if (HELIUS_DISABLED) return null;
  const explicit = typeof env.HELIUS_WS_URL === "string" ? env.HELIUS_WS_URL.trim() : "";
  if (explicit) return explicit;
  const key = keyFrom(env);
  if (!key) return null;
  return `wss://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`;
}

const STANDARD_RPC = new Set([
  "getHealth",
  "getSlot",
  "getAccountInfo",
  "getBalance",
  "getTokenAccountsByOwner",
  "getSignaturesForAddress",
  "getTokenLargestAccounts",
  "getTokenSupply",
]);
const RPC_CACHE_TTL_MS = 15_000;
const HELIUS_MIN_GAP_MS = 150;
/** Max-usage / 429 cooldowns — avoid hammering a depleted Helius plan. */
const HELIUS_COOLDOWN_MS = 5 * 60_000;

let heliusCoolUntil = 0;
let lastHeliusAt = 0;
let heliusQueue: Promise<void> = Promise.resolve();
let lastRpcSource: "helius" | "fallback" | "cache" | "none" = "none";

export function lastSolanaRpcSource(): "helius" | "fallback" | "cache" | "none" {
  return lastRpcSource;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function paceHelius(): Promise<void> {
  const run = heliusQueue.then(async () => {
    const wait = lastHeliusAt + HELIUS_MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastHeliusAt = Date.now();
  });
  heliusQueue = run.catch(() => undefined);
  await run;
}

function quotaLimited(status: number, message: string): boolean {
  return status === 429 || status === 402 || /max usage|rate limit|too many requests|quota/i.test(message);
}

function cacheKeyFor(method: string, params: unknown[]): string {
  return `solana-rpc:${method}:${JSON.stringify(params)}`;
}

type RpcAttempt = { ok: true; result: unknown } | { ok: false; status: number; message: string; quota: boolean };

async function postRpc(
  url: string,
  method: string,
  params: unknown[],
  fetchImpl: FetchLike,
  headers: Record<string, string>,
): Promise<RpcAttempt> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "helius_unreachable";
    return { ok: false, status: 0, message, quota: false };
  }
  const payload = (await response.json().catch(() => null)) as { result?: unknown; error?: { message?: unknown } } | null;
  const message = typeof payload?.error?.message === "string" ? payload.error.message : `HTTP ${response.status}`;
  if (!response.ok || !payload || payload.error) {
    return { ok: false, status: response.status, message, quota: quotaLimited(response.status, message) };
  }
  return { ok: true, result: payload.result };
}

/**
 * Shyft Solana RPC (server-only). SHYFT_RPC_URL is used when it points at Shyft over HTTPS;
 * otherwise SHYFT_API_KEY builds the standard Shyft RPC URL. Never return this string to a browser.
 */
export function shyftRpcEndpoint(env: HeraIntelEnv): string | null {
  const explicit = typeof env.SHYFT_RPC_URL === "string" ? env.SHYFT_RPC_URL.trim() : "";
  if (explicit.startsWith("https://") && /shyft/i.test(explicit)) return explicit;
  const key = typeof env.SHYFT_API_KEY === "string" ? env.SHYFT_API_KEY.trim() : "";
  if (key.length < 8 || key === "[SENSITIVE]") return null;
  return `https://rpc.shyft.to?api_key=${encodeURIComponent(key)}`;
}

export type ShyftProbe = {
  configured: boolean;
  ok: boolean;
  slot: number | null;
  reason: "ready" | "not_configured" | "unreachable";
};

/** Read-only Shyft health: one getSlot. Never returns the endpoint, key, or raw upstream error text. */
export async function probeShyft(env: HeraIntelEnv, fetchImpl: FetchLike = fetch): Promise<ShyftProbe> {
  const endpoint = shyftRpcEndpoint(env);
  if (!endpoint) return { configured: false, ok: false, slot: null, reason: "not_configured" };
  const attempt = await postRpc(
    endpoint,
    "getSlot",
    [],
    fetchImpl,
    { accept: "application/json", "content-type": "application/json" },
  );
  if (!attempt.ok || typeof attempt.result !== "number" || !Number.isFinite(attempt.result)) {
    return { configured: true, ok: false, slot: null, reason: "unreachable" };
  }
  return { configured: true, ok: true, slot: attempt.result, reason: "ready" };
}

function fallbackTargets(env: HeraIntelEnv): Array<{ url: string; headers: Record<string, string> }> {
  const headers = { accept: "application/json", "content-type": "application/json" };
  const targets: Array<{ url: string; headers: Record<string, string> }> = [];
  const shyft = shyftRpcEndpoint(env);
  if (shyft) targets.push({ url: shyft, headers });
  const flux = fluxRpcEndpoint(env);
  if (flux) targets.push({ url: flux, headers: { ...headers, ...fluxAuthHeaders(env) } });
  const alchemyExplicit = typeof env.ALCHEMY_SOLANA_RPC_URL === "string" ? env.ALCHEMY_SOLANA_RPC_URL.trim() : "";
  if (alchemyExplicit.startsWith("https://")) {
    targets.push({ url: alchemyExplicit, headers });
  } else {
    const alchemyKey = typeof env.ALCHEMY_API_KEY === "string" ? env.ALCHEMY_API_KEY.trim() : "";
    if (alchemyKey.length > 8 && alchemyKey !== "[SENSITIVE]") {
      targets.push({ url: `https://solana-mainnet.g.alchemy.com/v2/${encodeURIComponent(alchemyKey)}`, headers });
    }
  }
  const explicit = typeof env.SOLANA_RPC_URL === "string" ? env.SOLANA_RPC_URL.trim() : "";
  if (explicit.startsWith("https://") && !/helius-rpc\.com/i.test(explicit)) targets.push({ url: explicit, headers });
  targets.push({ url: "https://api.mainnet-beta.solana.com", headers });
  return targets;
}

export function heliusQuotaSnapshot() {
  return getProviderBreaker("helius").snapshot();
}

/** Standard Solana JSON-RPC with Helius first, then cache, deduplication, pacing, circuit breaker, and compatible fallbacks. */
export async function solanaJsonRpc(
  env: HeraIntelEnv,
  method: string,
  params: unknown[],
  fetchImpl: FetchLike = fetch,
): Promise<unknown> {
  const live = fetchImpl === fetch;
  const cacheKey = cacheKeyFor(method, params);
  if (live) {
    const cached = cacheGetJson<unknown>(cacheKey, RPC_CACHE_TTL_MS);
    if (cached !== null) {
      lastRpcSource = "cache";
      return cached;
    }
  }

  const runRpc = async (): Promise<unknown> => {
    const breaker = getProviderBreaker("helius");
    const endpoint = heliusHttpEndpoint(env);
    const headers = { accept: "application/json", "content-type": "application/json" };
    let lastMessage = HELIUS_DISABLED ? "solana_rpc_unavailable" : "helius_unreachable";

    if (endpoint && (!live || (!breaker.isOpen() && Date.now() >= heliusCoolUntil))) {
      if (live) await paceHelius();
      const primary = await postRpc(endpoint, method, params, fetchImpl, headers);
      if (primary.ok) {
        lastRpcSource = "helius";
        if (live) {
          breaker.recordSuccess(200);
          cacheSetJson(cacheKey, primary.result);
        }
        return primary.result;
      }
      lastMessage = primary.message;
      if (primary.quota) {
        heliusCoolUntil = Date.now() + HELIUS_COOLDOWN_MS;
        breaker.recordQuotaOrRestricted(primary.status || 429, primary.message, HELIUS_COOLDOWN_MS);
      } else {
        breaker.recordFailure(primary.status, primary.message, 3, 60_000);
      }
      if (!STANDARD_RPC.has(method)) throw new Error(redactHelius(lastMessage, env));
    } else if (!endpoint && !STANDARD_RPC.has(method)) {
      throw new Error("helius_not_configured");
    } else if (endpoint) {
      lastMessage = `helius_quota_cooldown (${breaker.remainingCooldownSec()}s)`;
    }

    if (STANDARD_RPC.has(method)) {
      for (const target of fallbackTargets(env)) {
        const nextMethod = method === "getHealth" ? "getHealth" : method;
        const attempt = await postRpc(target.url, nextMethod, method === "getHealth" ? [] : params, fetchImpl, target.headers);
        if (attempt.ok) {
          lastRpcSource = "fallback";
          breaker.recordFallback();
          if (live) cacheSetJson(cacheKey, attempt.result);
          return attempt.result;
        }
        if (method === "getHealth") {
          const slot = await postRpc(target.url, "getSlot", [], fetchImpl, target.headers);
          if (slot.ok) {
            lastRpcSource = "fallback";
            breaker.recordFallback();
            if (live) cacheSetJson(cacheKey, "ok");
            return "ok";
          }
        }
        lastMessage = attempt.message;
      }
    }

    throw new Error(redactHelius(lastMessage, env));
  };

  return live ? dedupeInFlight(cacheKey, runRpc) : runRpc();
}

async function rpc(
  env: HeraIntelEnv,
  method: string,
  params: unknown[],
  fetchImpl: FetchLike,
): Promise<unknown> {
  if (!heliusHttpEndpoint(env) && !STANDARD_RPC.has(method)) throw new Error("helius_not_configured");
  return solanaJsonRpc(env, method, params, fetchImpl);
}

export async function probeHelius(env: HeraIntelEnv, fetchImpl: FetchLike = fetch): Promise<HeliusProbe> {
  if (!heliusConfigured(env)) {
    return { configured: false, ok: false, slot: null, reason: "not_configured", source: "none" };
  }
  try {
    await rpc(env, "getHealth", [], fetchImpl);
    const slot = await rpc(env, "getSlot", [], fetchImpl);
    const source = lastSolanaRpcSource();
    const ok = typeof slot === "number" && Number.isFinite(slot);
    const quotaFallback = source === "fallback" || source === "cache";
    return {
      configured: true,
      ok,
      slot: typeof slot === "number" ? slot : null,
      reason: !ok ? "unreachable" : quotaFallback ? "quota_fallback" : "ready",
      source,
    };
  } catch {
    return { configured: true, ok: false, slot: null, reason: "unreachable", source: lastSolanaRpcSource() };
  }
}

export async function recentSignatures(
  env: HeraIntelEnv,
  address: string,
  fetchImpl: FetchLike = fetch,
): Promise<HeliusSignature[]> {
  if (!isSolanaAddress(address)) return [];
  const result = await rpc(env, "getSignaturesForAddress", [address, { limit: 8 }], fetchImpl);
  if (!Array.isArray(result)) return [];
  return result.slice(0, 8).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const item = row as { signature?: unknown; slot?: unknown; err?: unknown; blockTime?: unknown };
    if (typeof item.signature !== "string" || !item.signature) return [];
    return [{
      signature: item.signature,
      slot: typeof item.slot === "number" ? item.slot : null,
      failed: item.err != null,
      blockTime: typeof item.blockTime === "number" ? item.blockTime : null,
    }];
  });
}

function tokenFromAccount(value: unknown): HeliusWalletToken | null {
  if (!value || typeof value !== "object") return null;
  const parsed = (value as { account?: { data?: { parsed?: { info?: unknown } } } }).account?.data?.parsed?.info;
  if (!parsed || typeof parsed !== "object") return null;
  const info = parsed as { mint?: unknown; tokenAmount?: { amount?: unknown; decimals?: unknown } };
  if (typeof info.mint !== "string" || !isSolanaAddress(info.mint)) return null;
  const amount = info.tokenAmount?.amount;
  if (typeof amount !== "string" || !/^\d+$/.test(amount) || amount === "0") return null;
  const decimals = info.tokenAmount?.decimals;
  return {
    mint: info.mint,
    amount,
    decimals: typeof decimals === "number" ? decimals : null,
  };
}

export async function trackWallet(
  env: HeraIntelEnv,
  address: string,
  fetchImpl: FetchLike = fetch,
): Promise<HeliusWallet> {
  if (!isSolanaAddress(address)) return { ok: false, lamports: null, tokens: [] };
  const balance = await rpc(env, "getBalance", [address], fetchImpl);
  const lamports = balance && typeof balance === "object" && typeof (balance as { value?: unknown }).value === "number"
    ? (balance as { value: number }).value
    : null;
  const tokens: HeliusWalletToken[] = [];
  for (const programId of [TOKEN_PROGRAM, TOKEN_2022_PROGRAM]) {
    if (tokens.length >= 12) break;
    const accounts = await rpc(
      env,
      "getTokenAccountsByOwner",
      [address, { programId }, { encoding: "jsonParsed" }],
      fetchImpl,
    );
    const rows = accounts && typeof accounts === "object" ? (accounts as { value?: unknown }).value : null;
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const token = tokenFromAccount(row);
      if (!token) continue;
      tokens.push(token);
      if (tokens.length >= 12) break;
    }
  }
  return { ok: lamports != null, lamports, tokens };
}

export async function discoverNewTokens(
  env: HeraIntelEnv,
  limit = 8,
  fetchImpl: FetchLike = fetch,
): Promise<HeliusNewToken[]> {
  if (!heliusConfigured(env)) return [];
  const cap = Math.max(1, Math.min(limit, 12));
  try {
    const result = await rpc(env, "searchAssets", [{
      page: 1,
      limit: cap,
      tokenType: "fungible",
      sortBy: { sortBy: "created", sortDirection: "desc" },
    }], fetchImpl);
    const items = result && typeof result === "object" ? (result as { items?: unknown }).items : null;
    if (!Array.isArray(items)) return [];
    return items.slice(0, cap).flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const row = item as { id?: unknown; content?: { metadata?: { symbol?: unknown; name?: unknown } } };
      if (typeof row.id !== "string" || !isSolanaAddress(row.id)) return [];
      const symbol = row.content?.metadata?.symbol;
      const name = row.content?.metadata?.name;
      return [{
        mint: row.id,
        symbol: typeof symbol === "string" && symbol.trim() ? symbol.trim().slice(0, 24) : null,
        name: typeof name === "string" && name.trim() ? name.trim().slice(0, 64) : null,
      }];
    });
  } catch {
    return [];
  }
}
