/**
 * RugCheck (Solana token risk).
 * Docs: https://fluxrpc.com/docs/rugcheck
 * Auth: X-API-KEY header (preferred) or ?key= query parameter.
 * Shield host is independent of the account API key and of FluxRPC credentials.
 * Read-only. Never clearance for SynScan. No live trading.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "./httpUtil.js";

export const RUGCHECK_API_BASE = "https://api.rugcheck.xyz";
const RUGCHECK_SHIELD_BASE = "https://shield.rugcheck.xyz";
const CACHE_TTL_MS = 30_000;

export type RugCheckRisk = {
  name?: string;
  value?: string;
  description?: string;
  score?: number;
  level?: string;
};

export type RugCheckSummary = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  mint: string;
  score: number | null;
  scoreNormalised: number | null;
  risks: RugCheckRisk[];
  rugged: boolean | null;
  summary: string;
  liveTrading: false;
};

function clean(value: string | undefined): string {
  return (value || "").trim().replace(/^["']|["']$/g, "");
}

function keyOf(env: Record<string, string | undefined>): string | null {
  const key = clean(env.RUGCHECK_API_KEY);
  if (key.length > 6 && key !== "[SENSITIVE]") return key;
  const rawUrl = clean(env.RUGCHECK_API_URL);
  if (rawUrl.startsWith("https://")) {
    try {
      const embedded = new URL(rawUrl).searchParams.get("key") || "";
      if (embedded.length > 6) return embedded;
    } catch {
      return null;
    }
  }
  return null;
}

function shieldKeyOf(env: Record<string, string | undefined>): string | null {
  const raw = clean(env.RUGCHECK_SHIELD_KEY);
  if (!raw || raw === "[SENSITIVE]") return null;
  if (raw.startsWith("https://")) {
    try {
      const embedded = new URL(raw).searchParams.get("key") || "";
      return embedded.length > 6 ? embedded : null;
    } catch {
      return null;
    }
  }
  return raw.length > 6 ? raw : null;
}

export function rugcheckApiBase(env: Record<string, string | undefined> = process.env): string {
  const raw = clean(env.RUGCHECK_API_URL);
  if (raw.startsWith("https://")) {
    try {
      const host = new URL(raw).hostname;
      if (host === "api.rugcheck.xyz") return RUGCHECK_API_BASE;
    } catch {
      return RUGCHECK_API_BASE;
    }
  }
  return RUGCHECK_API_BASE;
}

export function rugcheckConfigured(_env: Record<string, string | undefined> = process.env): boolean {
  return true;
}

export function rugcheckKeyed(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(keyOf(env));
}

function headersFor(key: string | null): Record<string, string> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (key) headers["X-API-KEY"] = key;
  return headers;
}

export async function pingRugcheck(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; ms: number; detail: string }> {
  const t0 = Date.now();
  try {
    const res = await fetchWithRetry(
      `${rugcheckApiBase(env)}/ping`,
      { headers: headersFor(keyOf(env)), timeoutMs: 10_000, retries: 1 },
      fetchImpl,
    );
    const text = await res.text();
    return { ok: res.ok && /pong/i.test(text), ms: Date.now() - t0, detail: res.ok ? "pong" : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, ms: Date.now() - t0, detail: err instanceof Error ? err.message : "error" };
  }
}

function unavailable(mint: string, reason: string): RugCheckSummary {
  return {
    mint,
    liveTrading: false,
    ok: false,
    freshness: "UNAVAILABLE",
    score: null,
    scoreNormalised: null,
    risks: [],
    rugged: null,
    summary: `RugCheck: UNAVAILABLE — ${reason}. Do not invent risk scores.`,
  };
}

function parseSummary(mint: string, body: {
  score?: number;
  score_normalised?: number;
  risks?: RugCheckRisk[];
  rugged?: boolean;
  tokenMeta?: { name?: string; symbol?: string };
}): RugCheckSummary {
  const risks = Array.isArray(body.risks) ? body.risks : [];
  const score = typeof body.score === "number" ? body.score : null;
  const scoreNormalised = typeof body.score_normalised === "number" ? body.score_normalised : null;
  const rugged = typeof body.rugged === "boolean" ? body.rugged : null;
  const top = risks
    .slice(0, 5)
    .map((r) => `${r.name || "risk"}${r.level ? `(${r.level})` : ""}`)
    .join(", ");
  return {
    mint,
    liveTrading: false,
    ok: true,
    freshness: "LIVE",
    score,
    scoreNormalised,
    risks,
    rugged,
    summary: [
      `[LIVE] RugCheck ${body.tokenMeta?.symbol || mint}`,
      `score=${score ?? "n/a"}`,
      `scoreNorm=${scoreNormalised ?? "n/a"}`,
      `rugged=${rugged ?? "n/a"}`,
      top ? `risks=${top}` : "risks=none_listed",
      "Advisory only — never SynScan clearance. No live trading.",
    ].join(" "),
  };
}

async function readSummary(
  base: string,
  mint: string,
  key: string | null,
  fetchImpl: typeof fetch,
): Promise<{ status: number; body: Parameters<typeof parseSummary>[1] | null }> {
  const res = await fetchWithRetry(
    `${base}/v1/tokens/${encodeURIComponent(mint)}/report/summary`,
    { headers: headersFor(key), timeoutMs: 12_000, retries: 2 },
    fetchImpl,
  );
  if (!res.ok) return { status: res.status, body: null };
  return { status: res.status, body: (await res.json()) as Parameters<typeof parseSummary>[1] };
}

export async function fetchRugcheckReport(
  mint: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; freshness: "LIVE" | "CACHED" | "UNAVAILABLE"; body: unknown }> {
  const token = mint.trim();
  if (!token) return { ok: false, freshness: "UNAVAILABLE", body: null };
  const cacheKey = `rugcheck:report:solana:${token}`;
  const liveFetch = fetchImpl === fetch;
  const cached = liveFetch ? cacheGetJson<unknown>(cacheKey, CACHE_TTL_MS) : null;
  if (cached) return { ok: true, freshness: "CACHED", body: cached };
  try {
    const res = await fetchWithRetry(
      `${rugcheckApiBase(env)}/v1/tokens/${encodeURIComponent(token)}/report`,
      { headers: headersFor(keyOf(env)), timeoutMs: 12_000, retries: 2 },
      fetchImpl,
    );
    if (!res.ok) return { ok: false, freshness: "UNAVAILABLE", body: null };
    const body = await res.json();
    if (liveFetch) cacheSetJson(cacheKey, body);
    return { ok: true, freshness: "LIVE", body };
  } catch {
    return { ok: false, freshness: "UNAVAILABLE", body: null };
  }
}

export async function fetchRugcheckSummary(
  mint: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<RugCheckSummary> {
  const token = mint.trim();
  if (!token) return unavailable(token, "empty mint");
  const cacheKey = `rugcheck:summary:solana:${token}`;
  const liveFetch = fetchImpl === fetch;
  const cached = liveFetch ? cacheGetJson<RugCheckSummary>(cacheKey, CACHE_TTL_MS) : null;
  if (cached) return { ...cached, freshness: "CACHED" };

  try {
    const primary = await readSummary(rugcheckApiBase(env), token, keyOf(env), fetchImpl);
    if (primary.body) {
      const out = parseSummary(token, primary.body);
      if (liveFetch) cacheSetJson(cacheKey, out);
      return out;
    }

    const shield = shieldKeyOf(env);
    const canFallback = primary.status === 429 || primary.status >= 500;
    if (shield && canFallback) {
      const fallback = await readSummary(RUGCHECK_SHIELD_BASE, token, shield, fetchImpl);
      if (fallback.body) {
        const out = parseSummary(token, fallback.body);
        if (liveFetch) cacheSetJson(cacheKey, out);
        return out;
      }
      return unavailable(token, `HTTP ${primary.status}; shield HTTP ${fallback.status}`);
    }

    if (primary.status === 429) return unavailable(token, "rate limited");
    if (primary.status === 401 || primary.status === 403) return unavailable(token, `authentication HTTP ${primary.status}`);
    return unavailable(token, `HTTP ${primary.status}`);
  } catch (err) {
    const shield = shieldKeyOf(env);
    if (shield) {
      try {
        const fallback = await readSummary(RUGCHECK_SHIELD_BASE, token, shield, fetchImpl);
        if (fallback.body) {
          const out = parseSummary(token, fallback.body);
          if (liveFetch) cacheSetJson(cacheKey, out);
          return out;
        }
      } catch {
        /* keep unavailable */
      }
    }
    return unavailable(token, err instanceof Error ? err.message : "error");
  }
}
