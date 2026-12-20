import { signOwnerGrant, verifyOwnerGrantRecord } from "../../lib/server/ownerGrant.js";
import {
  isOwnerDeviceRevoked,
  upsertOwnerBoundDevice,
} from "../../lib/server/owner/heraDirect.js";
import {
  emailsMatch,
  ownerFromAccessToken,
  ownerFromPassword,
  type OwnerCheck,
  type OwnerEnv,
} from "../../lib/server/ownerSession.js";
import { verifyTurnstileToken } from "../../lib/server/turnstile.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "./viteDevServer.js";

type UnlockPayload = {
  email?: string;
  password?: string;
  grant?: string;
  deviceId?: string;
  deviceLabel?: string;
  platform?: string;
  turnstileToken?: string;
};

type JsonBody = {
  ok?: boolean;
  grant?: string;
  expiresAt?: number;
  deviceBound?: boolean;
  error?: string;
};

const GRANT_TTL_MS = 90 * 86_400_000;

function readRequestBody(req: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

type OwnerUnlockDeps = {
  verifyAccessToken: (token: string, env: OwnerEnv) => Promise<OwnerCheck>;
  verifyPassword: (email: string, password: string, env: OwnerEnv) => Promise<OwnerCheck>;
};

const defaultDeps: OwnerUnlockDeps = {
  verifyAccessToken: ownerFromAccessToken,
  verifyPassword: ownerFromPassword,
};

function bearerFrom(authorization: string | null | undefined): string | null {
  if (!authorization) return null;
  const match = authorization.match(/^Bearer\s+(\S+)/i);
  return match?.[1]?.trim() || null;
}

function issueGrant(
  email: string,
  env: OwnerEnv,
  deviceId?: string | null,
): { grant: string; expiresAt: number } | null {
  const expiresAt = Date.now() + GRANT_TTL_MS;
  const grant = signOwnerGrant(email, expiresAt, env, deviceId);
  return grant ? { grant, expiresAt } : null;
}

export async function handleOwnerUnlock(
  payload: UnlockPayload,
  env: OwnerEnv,
  authorization?: string | null,
  deps: OwnerUnlockDeps = defaultDeps,
  remoteip?: string | null,
): Promise<{ statusCode: number; body: JsonBody }> {
  const token = bearerFrom(authorization);
  const email = payload.email?.trim() ?? "";
  const password = payload.password ?? "";

  // Bot check on password/email unlock only — bearer refresh / companion must stay low-latency.
  if (!token && (email || password)) {
    const turnstile = await verifyTurnstileToken(payload.turnstileToken, env, remoteip);
    if (!turnstile.ok) {
      return { statusCode: 403, body: { error: turnstile.error } };
    }
    // Fail closed in production when TURNSTILE_SECRET_KEY is missing (same as /api/auth/turnstile).
    if (
      turnstile.skipped &&
      (env.VERCEL_ENV === "production" || env.NODE_ENV === "production")
    ) {
      return {
        statusCode: 503,
        body: { error: "Bot protection is not configured on this server." },
      };
    }
  }

  let check: OwnerCheck | null = null;
  if (token) check = await deps.verifyAccessToken(token, env);
  else if (email || password) check = await deps.verifyPassword(email, password, env);
  else return { statusCode: 400, body: { error: "Sign in with the owner account." } };

  if (check && !check.ok) return { statusCode: check.status, body: { error: check.error } };
  if (!check) return { statusCode: 401, body: { error: "Sign in with the owner account." } };

  const deviceId = typeof payload.deviceId === "string" ? payload.deviceId.trim().slice(0, 128) : "";
  if (deviceId) {
    const revoked = await isOwnerDeviceRevoked(env, deviceId);
    if (revoked) {
      return {
        statusCode: 401,
        body: { error: "This device binding was revoked. Re-bind with your owner account and authenticator." },
      };
    }
  }

  // Existing signed grants may refresh without interactive aal2 (companion / cold start).
  // If the prior grant was bound to a deviceId, the caller must match that deviceId.
  // First-time unlock still requires authenticator aal2.
  const priorRecord = payload.grant ? verifyOwnerGrantRecord(payload.grant, env) : null;
  const deviceMatches = !priorRecord?.deviceId || (Boolean(deviceId) && priorRecord.deviceId === deviceId);
  const refreshingTrustedGrant = Boolean(
    priorRecord && deviceMatches && check.ok && emailsMatch(priorRecord.email, check.email),
  );
  if (check.ok && !refreshingTrustedGrant && (check.aal ?? "aal1") !== "aal2") {
    return {
      statusCode: 401,
      body: { error: "Confirm your authenticator code, then unlock owner access again." },
    };
  }

  const issued = issueGrant(check.email, env, deviceId || null);
  if (!issued) {
    return { statusCode: 503, body: { error: "Owner signing key is not configured on this server." } };
  }

  let deviceBound = false;
  if (deviceId && check.ok) {
    deviceBound = await upsertOwnerBoundDevice(env, {
      deviceId,
      userId: check.userId,
      deviceLabel: typeof payload.deviceLabel === "string" ? payload.deviceLabel : "Hera Companion",
      platform: typeof payload.platform === "string" ? payload.platform : "android",
      grant: issued.grant,
    });
  }

  return {
    statusCode: 200,
    body: { ok: true, grant: issued.grant, expiresAt: issued.expiresAt, ...(deviceId ? { deviceBound } : {}) },
  };
}

function remoteIpFrom(
  headers?: { [key: string]: string | string[] | undefined },
): string | null {
  const forwarded = headers?.["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string" && raw.trim()) return raw.split(",")[0]?.trim() || null;
  const real = headers?.["x-real-ip"];
  return typeof real === "string" ? real.trim() : null;
}

async function respondJson(
  req: NodeJS.ReadableStream & { headers?: { authorization?: string | string[]; [key: string]: string | string[] | undefined } },
  res: { statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void },
  env: OwnerEnv,
) {
  try {
    const rawAuth = req.headers?.authorization;
    const authorization = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
    const raw = await readRequestBody(req);
    const payload = (raw.trim() ? JSON.parse(raw) : {}) as UnlockPayload;
    const result = await handleOwnerUnlock(payload, env, authorization, defaultDeps, remoteIpFrom(req.headers));
    res.statusCode = result.statusCode;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result.body));
  } catch {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Owner unlock unavailable." }));
  }
}

export function configureOwnerUnlockApi(server: ViteDevServer, env: OwnerEnv) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "POST") {
      next();
      return;
    }
    await respondJson(req, res, env);
  };
  useApiRoute(server, "/api/owner-unlock", middleware);
  useApiRoute(server, "/api/ownerUnlock", middleware);
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  body?: unknown;
  headers?: { authorization?: string | string[]; [key: string]: string | string[] | undefined };
};

type ServerlessResponse = {
  status?(statusCode: number): ServerlessResponse;
  json?(body: unknown): void;
  statusCode?: number;
  setHeader?(name: string, value: string): void;
  end?(body?: string): void;
};

function sendUnlockResult(
  res: ServerlessResponse & Partial<{ statusCode: number; setHeader: (k: string, v: string) => void; end: (b: string) => void }>,
  result: { statusCode: number; body: JsonBody },
) {
  if (typeof res.status === "function") {
    const reply = res.status(result.statusCode);
    if (typeof reply.json === "function") {
      reply.json(result.body);
      return;
    }
  }
  res.statusCode = result.statusCode;
  res.setHeader?.("Content-Type", "application/json");
  res.end?.(JSON.stringify(result.body));
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method !== "POST") {
    sendUnlockResult(res, { statusCode: 405, body: { error: "Method not allowed" } });
    return;
  }

  let payload: UnlockPayload = {};
  try {
    if (typeof req.body === "string" && req.body.trim()) {
      payload = JSON.parse(req.body) as UnlockPayload;
    } else if (req.body && typeof req.body === "object" && Object.keys(req.body as object).length) {
      payload = req.body as UnlockPayload;
    } else {
      const raw = await readRequestBody(req);
      payload = raw.trim() ? (JSON.parse(raw) as UnlockPayload) : {};
    }
  } catch {
    sendUnlockResult(res, { statusCode: 400, body: { error: "Invalid request" } });
    return;
  }

  const rawAuth = req.headers?.authorization;
  const authorization = Array.isArray(rawAuth) ? rawAuth[0] : rawAuth;
  const result = await handleOwnerUnlock(
    payload,
    process.env,
    authorization,
    defaultDeps,
    remoteIpFrom(req.headers),
  );
  sendUnlockResult(res, result);
}
