import { verifyTurnstileToken } from "../../../lib/server/turnstile.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Payload = { turnstileToken?: string };

function readBody(req: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function remoteIpFrom(headers?: { [key: string]: string | string[] | undefined }): string | null {
  const forwarded = headers?.["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string" && raw.trim()) return raw.split(",")[0]?.trim() || null;
  const real = headers?.["x-real-ip"];
  return typeof real === "string" ? real.trim() : null;
}

export async function handleTurnstileVerify(
  payload: Payload,
  env: Record<string, string | undefined>,
  remoteip?: string | null,
): Promise<{ statusCode: number; body: { ok?: boolean; error?: string } }> {
  // Secret must only come from TURNSTILE_SECRET_KEY — never VITE_* (those ship to browsers).
  if ((env.VITE_TURNSTILE_SECRET_KEY || "").trim()) {
    return {
      statusCode: 503,
      body: { error: "Misconfigured bot protection. Remove VITE_TURNSTILE_SECRET_KEY." },
    };
  }

  const result = await verifyTurnstileToken(payload.turnstileToken, env, remoteip);
  if (!result.ok) {
    return { statusCode: 403, body: { error: result.error } };
  }
  if (result.skipped && (env.VERCEL_ENV === "production" || env.NODE_ENV === "production")) {
    return { statusCode: 503, body: { error: "Bot protection is not configured on this server." } };
  }
  return { statusCode: 200, body: { ok: true } };
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  body?: unknown;
  headers?: { [key: string]: string | string[] | undefined };
};

type ServerlessResponse = {
  status?(statusCode: number): ServerlessResponse;
  json?(body: unknown): void;
  statusCode?: number;
  setHeader?(name: string, value: string): void;
  end?(body?: string): void;
};

function send(
  res: ServerlessResponse,
  result: { statusCode: number; body: { ok?: boolean; error?: string } },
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

async function respond(
  req: ServerlessRequest,
  res: ServerlessResponse,
  env: Record<string, string | undefined>,
) {
  try {
    let payload: Payload = {};
    if (typeof req.body === "string" && req.body.trim()) {
      payload = JSON.parse(req.body) as Payload;
    } else if (req.body && typeof req.body === "object") {
      payload = req.body as Payload;
    } else {
      const raw = await readBody(req);
      payload = raw.trim() ? (JSON.parse(raw) as Payload) : {};
    }
    const result = await handleTurnstileVerify(payload, env, remoteIpFrom(req.headers));
    send(res, result);
  } catch {
    send(res, { statusCode: 400, body: { error: "Invalid request." } });
  }
}

export function configureAuthTurnstileApi(
  server: ViteDevServer,
  env: Record<string, string | undefined>,
) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "POST") {
      next();
      return;
    }
    await respond(req, res, env);
  };
  useApiRoute(server, "/api/auth/turnstile", middleware);
}

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method !== "POST") {
    send(res, { statusCode: 405, body: { error: "Method not allowed" } });
    return;
  }
  await respond(req, res, process.env);
}
