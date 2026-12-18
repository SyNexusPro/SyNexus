/**
 * Shared read-only HTTP helpers for Titan market providers.
 * Never logs secret values.
 */

export type TimedResult<T> =
  | { ok: true; ms: number; value: T; status: number }
  | { ok: false; ms: number; error: string; status?: number };

export async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit & { timeoutMs?: number; retries?: number; retryOn?: number[] } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const timeoutMs = init.timeoutMs ?? 12_000;
  const retries = init.retries ?? 2;
  const retryOn = init.retryOn ?? [408, 425, 429, 500, 502, 503, 504];
  const { timeoutMs: _t, retries: _r, retryOn: _ro, ...rest } = init;
  let lastErr: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetchImpl(url, {
        ...rest,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (retryOn.includes(response.status) && attempt < retries) {
        const retryAfterSec = Number(response.headers.get("retry-after"));
        const backoffMs =
          Number.isFinite(retryAfterSec) && retryAfterSec > 0
            ? Math.min(retryAfterSec * 1000, 8_000)
            : Math.min(400 * 2 ** attempt + Math.floor(Math.random() * 250), 8_000);
        await sleep(backoffMs);
        continue;
      }
      return response;
    } catch (err) {
      lastErr = err;
      if (attempt >= retries) break;
      await sleep(Math.min(500 * 2 ** attempt + Math.floor(Math.random() * 200), 8_000));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || "fetch_failed"));
}

type CacheEntry = { at: number; payload: unknown };
const mem = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

export function cacheGetJson<T>(key: string, ttlMs: number): T | null {
  const hit = mem.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > ttlMs) return null;
  return hit.payload as T;
}

/** Read a previously cached real response when upstream is unavailable/rate-limited, along with exact age. */
export function cacheGetStaleJson<T>(key: string, maxStaleMs: number): { payload: T; ageMs: number } | null {
  const hit = mem.get(key);
  if (!hit) return null;
  const ageMs = Date.now() - hit.at;
  if (ageMs > maxStaleMs) {
    mem.delete(key);
    return null;
  }
  return { payload: hit.payload as T, ageMs };
}

export function cacheSetJson(key: string, payload: unknown, max = 400): void {
  if (mem.size >= max) {
    const first = mem.keys().next().value;
    if (first) mem.delete(first);
  }
  mem.set(key, { at: Date.now(), payload });
}

/** Coalesce concurrent identical upstream requests so bursts do not stampede rate-limited APIs. */
export function dedupeInFlight<T>(key: string, work: () => Promise<T>): Promise<T> {
  const existing = inflight.get(key) as Promise<T> | undefined;
  if (existing) return existing;
  const promise = work().finally(() => {
    if (inflight.get(key) === promise) inflight.delete(key);
  });
  inflight.set(key, promise);
  return promise;
}

export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export type ProviderQuotaSnapshot = {
  provider: string;
  state: CircuitState;
  consecutiveFailures: number;
  quotaHits: number;
  successCount: number;
  fallbackCount: number;
  lastStatus: number | null;
  lastError: string | null;
  openUntil: string | null;
};

class ProviderCircuitBreaker {
  readonly provider: string;
  private consecutiveFailures = 0;
  private quotaHits = 0;
  private successCount = 0;
  private fallbackCount = 0;
  private lastStatus: number | null = null;
  private lastError: string | null = null;
  private openUntilMs = 0;

  constructor(provider: string) {
    this.provider = provider;
  }

  state(now = Date.now()): CircuitState {
    if (this.openUntilMs === 0) return "CLOSED";
    return now < this.openUntilMs ? "OPEN" : "HALF_OPEN";
  }

  isOpen(now = Date.now()): boolean {
    return now < this.openUntilMs;
  }

  remainingCooldownSec(now = Date.now()): number {
    return Math.max(0, Math.ceil((this.openUntilMs - now) / 1000));
  }

  recordSuccess(status = 200): void {
    this.consecutiveFailures = 0;
    this.openUntilMs = 0;
    this.successCount += 1;
    this.lastStatus = status;
    this.lastError = null;
  }

  recordFallback(): void {
    this.fallbackCount += 1;
  }

  recordQuotaOrRestricted(status: number, reason: string, cooldownMs: number): void {
    this.consecutiveFailures += 1;
    this.quotaHits += 1;
    this.lastStatus = status;
    this.lastError = reason.slice(0, 160);
    this.openUntilMs = Date.now() + cooldownMs;
  }

  recordFailure(status: number, reason: string, threshold = 3, cooldownMs = 60_000): void {
    this.consecutiveFailures += 1;
    this.lastStatus = status;
    this.lastError = reason.slice(0, 160);
    if (this.consecutiveFailures >= threshold) {
      this.openUntilMs = Date.now() + cooldownMs;
    }
  }

  snapshot(): ProviderQuotaSnapshot {
    const now = Date.now();
    return {
      provider: this.provider,
      state: this.state(now),
      consecutiveFailures: this.consecutiveFailures,
      quotaHits: this.quotaHits,
      successCount: this.successCount,
      fallbackCount: this.fallbackCount,
      lastStatus: this.lastStatus,
      lastError: this.lastError,
      openUntil: this.openUntilMs > now ? new Date(this.openUntilMs).toISOString() : null,
    };
  }

  reset(): void {
    this.consecutiveFailures = 0;
    this.quotaHits = 0;
    this.successCount = 0;
    this.fallbackCount = 0;
    this.lastStatus = null;
    this.lastError = null;
    this.openUntilMs = 0;
  }
}

const breakers = new Map<string, ProviderCircuitBreaker>();

export function getProviderBreaker(provider: string): ProviderCircuitBreaker {
  let b = breakers.get(provider);
  if (!b) {
    b = new ProviderCircuitBreaker(provider);
    breakers.set(provider, b);
  }
  return b;
}

export function snapshotProviderQuotas(): ProviderQuotaSnapshot[] {
  return [...breakers.values()].map((b) => b.snapshot());
}

export function resetProviderBreakers(): void {
  for (const b of breakers.values()) b.reset();
}

export function resetHttpUtilCache(): void {
  mem.clear();
  inflight.clear();
  resetProviderBreakers();
}
