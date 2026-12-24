/**
 * Authenticated GoPlus access for SynScan, Hera, and Alexis.
 * Uses the app key and secret to mint a short-lived access token.
 * Never logs or returns credential values.
 */
import { createHash } from "node:crypto";

type Env = Record<string, string | undefined>;
type FetchLike = typeof fetch;

const DEFAULT_BASE = "https://api.gopluslabs.io/api/v1";

type CachedToken = { token: string; expiresAt: number };
let cached: CachedToken | null = null;
let inflight: Promise<string | null> | null = null;

export function goPlusApiBase(env: Env = process.env): string {
  const raw = (env.GOPLUS_API_URL || DEFAULT_BASE).trim().replace(/\/$/, "");
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "api.gopluslabs.io") return DEFAULT_BASE;
    return raw.endsWith("/api/v1") ? raw : `${url.origin}/api/v1`;
  } catch {
    return DEFAULT_BASE;
  }
}

export function goPlusCredentials(env: Env = process.env): { appKey: string; appSecret: string } | null {
  const appKey = (env.GOPLUS_API_KEY || env.GOPLUS_APP_KEY || "").trim();
  const appSecret = (env.GOPLUS_API_SECRET || "").trim();
  if (appKey.length < 8 || appSecret.length < 8) return null;
  return { appKey, appSecret };
}

export function goPlusConfigured(env: Env = process.env): boolean {
  return goPlusCredentials(env) != null;
}

export function goPlusSign(appKey: string, time: number, appSecret: string): string {
  return createHash("sha1").update(`${appKey}${time}${appSecret}`).digest("hex");
}

export function resetGoPlusTokenCache(): void {
  cached = null;
  inflight = null;
}

async function requestAccessToken(env: Env, fetchImpl: FetchLike): Promise<string | null> {
  const creds = goPlusCredentials(env);
  if (!creds) return null;
  const time = Math.floor(Date.now() / 1000);
  const response = await fetchImpl(`${goPlusApiBase(env)}/token`, {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      app_key: creds.appKey,
      time,
      sign: goPlusSign(creds.appKey, time, creds.appSecret),
    }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return null;
  const body = (await response.json().catch(() => null)) as {
    code?: unknown;
    result?: { access_token?: unknown; expires_in?: unknown };
  } | null;
  const token = typeof body?.result?.access_token === "string" ? body.result.access_token.trim() : "";
  // GoPlus may already prefix the issued credential with "Bearer ".
  if (!token || (body?.code != null && body.code !== 1 && body.code !== "1")) return null;
  const expiresIn = typeof body?.result?.expires_in === "number" ? body.result.expires_in : 3600;
  cached = { token, expiresAt: Date.now() + Math.max(60, expiresIn - 60) * 1000 };
  return token;
}

export async function getGoPlusAccessToken(env: Env = process.env, fetchImpl: FetchLike = fetch): Promise<string | null> {
  if (!goPlusCredentials(env)) return null;
  if (cached && cached.expiresAt > Date.now()) return cached.token;
  if (inflight) return inflight;
  inflight = requestAccessToken(env, fetchImpl)
    .catch(() => null)
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

export async function goPlusRequestHeaders(
  env: Env = process.env,
  fetchImpl: FetchLike = fetch,
): Promise<{ headers: Record<string, string>; authenticated: boolean }> {
  const headers: Record<string, string> = { accept: "application/json" };
  const token = await getGoPlusAccessToken(env, fetchImpl);
  if (token) {
    headers.Authorization = /^Bearer\s/i.test(token) ? token : `Bearer ${token}`;
    return { headers, authenticated: true };
  }
  return { headers, authenticated: false };
}

function goPlusCodeOk(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  const code = (body as { code?: unknown }).code;
  return code === 1 || code === "1";
}

function goPlusRateLimited(status: number, body: unknown): boolean {
  if (status === 429) return true;
  if (!body || typeof body !== "object") return false;
  const code = (body as { code?: unknown }).code;
  const message = String((body as { message?: unknown }).message || "");
  return code === 4029 || code === "4029" || /too many requests/i.test(message);
}

async function readGoPlus(
  url: string,
  headers: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<{ status: number; body: unknown; ok: boolean; rateLimited: boolean }> {
  const response = await fetchImpl(url, {
    headers,
    signal: AbortSignal.timeout(8_000),
  });
  const body = response.ok || response.status === 429 ? await response.json().catch(() => null) : null;
  return {
    status: response.status,
    body,
    ok: response.ok && goPlusCodeOk(body),
    rateLimited: goPlusRateLimited(response.status, body),
  };
}

async function readGoPlusWithRetry(
  url: string,
  headers: Record<string, string>,
  fetchImpl: FetchLike,
): Promise<{ status: number; body: unknown; ok: boolean; rateLimited: boolean }> {
  let last = await readGoPlus(url, headers, fetchImpl);
  for (let attempt = 0; attempt < 2 && last.rateLimited; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    last = await readGoPlus(url, headers, fetchImpl);
  }
  return last;
}

export async function fetchGoPlusJson(
  pathAndQuery: string,
  env: Env = process.env,
  fetchImpl: FetchLike = fetch,
): Promise<{ ok: boolean; authenticated: boolean; status: number; body: unknown }> {
  const auth = await goPlusRequestHeaders(env, fetchImpl);
  const url = pathAndQuery.startsWith("http") ? pathAndQuery : `${goPlusApiBase(env)}${pathAndQuery}`;
  const first = await readGoPlusWithRetry(url, auth.headers, fetchImpl);
  if (first.ok || !auth.authenticated) {
    return { ok: first.ok, authenticated: auth.authenticated && first.ok, status: first.status, body: first.body };
  }
  const fallback = await readGoPlusWithRetry(url, { accept: "application/json" }, fetchImpl);
  return {
    ok: fallback.ok,
    authenticated: false,
    status: fallback.status,
    body: fallback.body,
  };
}
