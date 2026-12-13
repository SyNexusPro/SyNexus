type Bucket = { count: number; resetAt: number };

const ipBuckets = new Map<string, Bucket>();

/** Soft ceiling for inbound Alchemy webhook POSTs per IP (per isolate). */
export const ALCHEMY_WEBHOOK_IP_LIMIT = 120;
export const ALCHEMY_WEBHOOK_IP_WINDOW_MS = 60_000;

export type RateDecision = { ok: true } | { ok: false; retryAfterSec: number };

function prune(now: number): void {
  if (ipBuckets.size <= 4000) return;
  for (const [key, bucket] of ipBuckets) {
    if (now >= bucket.resetAt) ipBuckets.delete(key);
  }
}

export function resetAlchemyWebhookRateLimits(): void {
  ipBuckets.clear();
}

export function noteAlchemyWebhookRequest(ip: string): RateDecision {
  const now = Date.now();
  prune(now);
  const key = `ip:${ip || "unknown"}`;
  const entry = ipBuckets.get(key);
  if (!entry || now >= entry.resetAt) {
    ipBuckets.set(key, { count: 1, resetAt: now + ALCHEMY_WEBHOOK_IP_WINDOW_MS });
    return { ok: true };
  }
  if (entry.count >= ALCHEMY_WEBHOOK_IP_LIMIT) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { ok: true };
}
