/**
 * Santiment GraphQL — on-chain activity / exchange-flow style metrics (server-only).
 * Env: SANTIMENT_API_KEY, SANTIMENT_API_URL (default https://api.santiment.net/graphql).
 * Auth: prefer `X-Api-Key` (verified live); fall back to official `Authorization: Apikey …`.
 * Fail-soft. Never invent metrics. Never a trade signal.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry, sleep } from "./httpUtil.js";

const CACHE_TTL_MS = 120_000;
const RATE_LIMIT_COOLDOWN_MS = 90_000;
export const DEFAULT_SANTIMENT_API_URL = "https://api.santiment.net/graphql";
const SANTIMENT_UA = "SyNexusTitan/1.0 (+https://synexus.pro; intelligence)";

export type SantimentSlug = "bitcoin" | "ethereum" | "solana";

export type SantimentMetricPoint = {
  datetime: string;
  value: number;
};

export type SantimentBrief = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
  provider: "santiment";
  slug: SantimentSlug | string;
  metric: string;
  latest: number | null;
  asOf: string | null;
  points: number;
  summary: string;
  liveTrading: false;
};

let santimentCoolUntil = 0;
let lastSantimentAt = 0;

const ASSET_SLUG: Record<string, SantimentSlug> = {
  BTC: "bitcoin",
  BITCOIN: "bitcoin",
  ETH: "ethereum",
  ETHEREUM: "ethereum",
  SOL: "solana",
  SOLANA: "solana",
};

function apiKey(env: Record<string, string | undefined>): string | null {
  const key = (env.SANTIMENT_API_KEY || "").trim();
  return key.length > 8 && key !== "[SENSITIVE]" ? key : null;
}

export function santimentApiUrl(env: Record<string, string | undefined> = process.env): string {
  const raw = (env.SANTIMENT_API_URL || DEFAULT_SANTIMENT_API_URL).trim();
  if (!raw.startsWith("https://")) return DEFAULT_SANTIMENT_API_URL;
  return raw;
}

export function santimentConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(apiKey(env));
}

export function resolveSantimentSlug(query: string): SantimentSlug {
  const raw = query.trim().toUpperCase();
  return ASSET_SLUG[raw] || ASSET_SLUG[raw.replace(/[^A-Z]/g, "")] || "bitcoin";
}

function parsePoints(payload: unknown): SantimentMetricPoint[] {
  const root = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
  const data = root?.data && typeof root.data === "object" ? (root.data as Record<string, unknown>) : null;
  const metric = data?.getMetric && typeof data.getMetric === "object" ? (data.getMetric as Record<string, unknown>) : null;
  const series = metric?.timeseriesDataJson ?? metric?.timeseriesData;
  if (typeof series === "string") {
    try {
      return parsePoints({ data: { getMetric: { timeseriesDataJson: JSON.parse(series) } } });
    } catch {
      return [];
    }
  }
  if (!Array.isArray(series)) return [];
  const out: SantimentMetricPoint[] = [];
  for (const row of series) {
    if (!row || typeof row !== "object") continue;
    const rec = row as Record<string, unknown>;
    const datetime = typeof rec.datetime === "string" ? rec.datetime : null;
    const value = typeof rec.value === "number" ? rec.value : Number(rec.value);
    if (!datetime || !Number.isFinite(value)) continue;
    out.push({ datetime, value });
  }
  return out;
}

function santimentAuthHeaders(key: string, mode: "x-api-key" | "authorization"): Record<string, string> {
  const headers: Record<string, string> = {
    accept: "application/json",
    "content-type": "application/json",
    "user-agent": SANTIMENT_UA,
  };
  // Live probes: Authorization: Apikey is official but currently rate-limited on this plan;
  // X-Api-Key returns authenticated metric data with remaining quota.
  if (mode === "x-api-key") headers["X-Api-Key"] = key;
  else headers.Authorization = `Apikey ${key}`;
  return headers;
}

async function paceSantiment(): Promise<void> {
  const wait = Math.max(0, lastSantimentAt + 350 - Date.now(), santimentCoolUntil - Date.now());
  if (wait > 0) await sleep(wait);
  lastSantimentAt = Date.now();
}

export async function fetchSantimentMetricBrief(
  input: { asset?: string; metric?: string } = {},
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<SantimentBrief> {
  const slug = resolveSantimentSlug(input.asset || "bitcoin");
  const requested = (input.metric || "daily_active_addresses").trim() || "daily_active_addresses";
  // Allowlist only — never interpolate untrusted metric names into GraphQL.
  const ALLOWED_METRICS = new Set([
    "daily_active_addresses",
    "exchange_inflow",
    "exchange_outflow",
    "dev_activity",
    "social_volume_total",
    "transaction_volume",
    "mvrv_usd",
    "nvt",
  ]);
  const metric = ALLOWED_METRICS.has(requested) ? requested : "daily_active_addresses";
  const cacheKey = `santiment:${slug}:${metric}`;
  const cached = cacheGetJson<SantimentBrief>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  if (!santimentConfigured(env)) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      provider: "santiment",
      slug,
      metric,
      latest: null,
      asOf: null,
      points: 0,
      summary: "Santiment: NOT_CONFIGURED (set SANTIMENT_API_KEY). Do not invent on-chain metrics.",
      liveTrading: false,
    };
  }

  const query = `{
    getMetric(metric: "${metric}") {
      timeseriesDataJson(
        slug: "${slug}"
        from: "utc_now-7d"
        to: "utc_now"
        interval: "1d"
      )
    }
  }`;

  try {
    const key = apiKey(env)!;
    const live = fetchImpl === fetch;
    if (live) await paceSantiment();

    const modes: Array<"x-api-key" | "authorization"> = ["x-api-key", "authorization"];
    let lastStatus = 0;
    let json: unknown = null;
    for (const mode of modes) {
      if (live && Date.now() < santimentCoolUntil && mode === "authorization") continue;
      const res = await fetchWithRetry(
        santimentApiUrl(env),
        {
          method: "POST",
          headers: santimentAuthHeaders(key, mode),
          body: JSON.stringify({ query }),
          timeoutMs: 12_000,
          retries: mode === "x-api-key" ? 1 : 0,
          retryOn: [408, 425, 500, 502, 503, 504],
        },
        fetchImpl,
      );
      lastStatus = res.status;
      if (res.status === 429) {
        santimentCoolUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
        continue;
      }
      if (!res.ok) continue;
      json = await res.json().catch(() => null);
      break;
    }

    if (!json) {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "santiment",
        slug,
        metric,
        latest: null,
        asOf: null,
        points: 0,
        summary: `Santiment: UNAVAILABLE (HTTP ${lastStatus || "n/a"}). Do not invent ${metric} for ${slug}.`,
        liveTrading: false,
      };
    }
    const points = parsePoints(json);
    const latestPoint = points.length ? points[points.length - 1]! : null;
    if (!latestPoint) {
      const errors =
        json && typeof json === "object" && Array.isArray((json as { errors?: unknown }).errors)
          ? (json as { errors: Array<{ message?: string }> }).errors.map((e) => e.message || "error").join("; ")
          : "";
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        provider: "santiment",
        slug,
        metric,
        latest: null,
        asOf: null,
        points: 0,
        summary: `Santiment: UNAVAILABLE for ${slug}/${metric}${errors ? ` (${errors.slice(0, 160)})` : ""}. Do not invent on-chain metrics.`,
        liveTrading: false,
      };
    }
    const brief: SantimentBrief = {
      ok: true,
      freshness: "LIVE",
      provider: "santiment",
      slug,
      metric,
      latest: latestPoint.value,
      asOf: latestPoint.datetime,
      points: points.length,
      summary: `Santiment LIVE ${slug} ${metric}=${latestPoint.value.toLocaleString("en-US")} as of ${latestPoint.datetime} (${points.length} daily points). On-chain context only — not a buy/sell signal. No live trading.`,
      liveTrading: false,
    };
    cacheSetJson(cacheKey, brief);
    return brief;
  } catch {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      provider: "santiment",
      slug,
      metric,
      latest: null,
      asOf: null,
      points: 0,
      summary: `Santiment: UNAVAILABLE (request failed) for ${slug}/${metric}. Do not invent on-chain metrics.`,
      liveTrading: false,
    };
  }
}

/** Compact majors brief for venue desk / Alexis. */
export async function fetchSantimentMajorsBrief(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!santimentConfigured(env)) {
    return "Santiment: NOT_CONFIGURED. Do not invent active-address metrics.";
  }
  // Sequential to stay under SanAPI free-tier rate limits.
  const btc = await fetchSantimentMetricBrief({ asset: "BTC", metric: "daily_active_addresses" }, env, fetchImpl);
  const eth = await fetchSantimentMetricBrief({ asset: "ETH", metric: "daily_active_addresses" }, env, fetchImpl);
  const sol = await fetchSantimentMetricBrief({ asset: "SOL", metric: "daily_active_addresses" }, env, fetchImpl);
  return [
    "Santiment daily active addresses:",
    `- BTC: ${btc.ok ? btc.latest : btc.freshness}`,
    `- ETH: ${eth.ok ? eth.latest : eth.freshness}`,
    `- SOL: ${sol.ok ? sol.latest : sol.freshness}`,
    "Advisory on-chain activity only. No live trading.",
  ].join("\n");
}
