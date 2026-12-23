/**
 * In-memory API rate limits for brute-force and abuse protection.
 * Per-instance (Vercel serverless); complements client SecurityBot limits.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

export type RateLimitRule = { limit: number; windowMs: number };

export const AUTH_SENSITIVE_RULE: RateLimitRule = { limit: 12, windowMs: 15 * 60 * 1000 };
export const OWNER_SENSITIVE_RULE: RateLimitRule = { limit: 20, windowMs: 10 * 60 * 1000 };
export const DEFAULT_API_RULE: RateLimitRule = { limit: 180, windowMs: 60 * 1000 };

const SENSITIVE_PREFIXES = [
  "/api/owner-unlock",
  "/api/ownerUnlock",
  "/api/auth/turnstile",
  "/api/owner/",
  "/api/account/delete",
  "/api/invite",
  "/api/membership",
  "/api/trading-gateway/auth",
  "/api/trading-gateway/owner/",
];

export type RateDecision = { ok: true } | { ok: false; retryAfterSec: number };

function prune(now: number): void {
  if (buckets.size <= 8_000) return;
  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) buckets.delete(key);
  }
}

export function resetApiRateLimits(): void {
  buckets.clear();
}

export function isAuthSensitiveRoute(pathname: string): boolean {
  return SENSITIVE_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix));
}

export function ruleForRoute(pathname: string): RateLimitRule {
  if (
    pathname.includes("owner-unlock") ||
    pathname.includes("ownerUnlock") ||
    pathname.includes("/auth/turnstile") ||
    pathname.includes("/account/delete")
  ) {
    return AUTH_SENSITIVE_RULE;
  }
  if (pathname.startsWith("/api/owner/") || pathname.includes("/trading-gateway/owner/")) {
    return OWNER_SENSITIVE_RULE;
  }
  if (isAuthSensitiveRoute(pathname)) return AUTH_SENSITIVE_RULE;
  return DEFAULT_API_RULE;
}

export function takeApiRateLimit(key: string, rule: RateLimitRule): RateDecision {
  const now = Date.now();
  prune(now);
  const entry = buckets.get(key);
  if (!entry || now >= entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + rule.windowMs });
    return { ok: true };
  }
  if (entry.count >= rule.limit) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  entry.count += 1;
  return { ok: true };
}

export function clientKeyFromRequest(req: {
  headers: { [key: string]: string | string[] | undefined };
  socket?: { remoteAddress?: string };
}): string {
  const forwarded = req.headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip =
    (typeof raw === "string" ? raw.split(",")[0]?.trim() : "") ||
    (typeof req.headers["x-real-ip"] === "string" ? req.headers["x-real-ip"] : "") ||
    req.socket?.remoteAddress ||
    "unknown";
  return ip;
}
