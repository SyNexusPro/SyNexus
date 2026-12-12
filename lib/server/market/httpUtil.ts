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
        await sleep(400 * (attempt + 1) + Math.floor(Math.random() * 200));
        continue;
      }
      return response;
    } catch (err) {
      lastErr = err;
      if (attempt >= retries) break;
      await sleep(500 * (attempt + 1));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr || "fetch_failed"));
}

type CacheEntry = { at: number; payload: unknown };
const mem = new Map<string, CacheEntry>();

export function cacheGetJson<T>(key: string, ttlMs: number): T | null {
  const hit = mem.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > ttlMs) {
    mem.delete(key);
    return null;
  }
  return hit.payload as T;
}

export function cacheSetJson(key: string, payload: unknown, max = 400): void {
  if (mem.size >= max) {
    const first = mem.keys().next().value;
    if (first) mem.delete(first);
  }
  mem.set(key, { at: Date.now(), payload });
}

export function resetHttpUtilCache(): void {
  mem.clear();
}
