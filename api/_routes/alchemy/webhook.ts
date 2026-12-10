/**
 * POST /api/alchemy/webhook
 * Alchemy Address Activity deliveries for Titan AI (Hera / Alexis monitoring).
 * Signature-verified, deduped, rate-limited, stored securely. Read-only — no trading.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";
import { receiveAlchemyAddressActivityWebhook } from "../../../lib/server/alchemy/webhooks/receive.js";
import { alchemyWebhookHttpsUrl } from "../../../lib/server/alchemy/webhooks/config.js";

type Env = Record<string, string | undefined>;

function readBody(req: IncomingMessage, maxBytes = 1_000_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    req.on("data", (c) => {
      if (settled) return;
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      size += buf.length;
      if (size > maxBytes) {
        settled = true;
        resolve("__TOO_LARGE__");
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function send(
  res: { statusCode: number; setHeader: (n: string, v: string) => void; end: (b?: string) => void },
  status: number,
  body: Record<string, unknown>,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (status === 429 && typeof body.retryAfterSec === "number") {
    res.setHeader("Retry-After", String(body.retryAfterSec));
  }
  if (status === 405) res.setHeader("Allow", "POST, GET");
  res.end(JSON.stringify(body));
}

export async function handleAlchemyWebhook(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method === "GET") {
    send(res, 200, {
      ok: true,
      service: "titan-alchemy-address-activity",
      webhookUrl: alchemyWebhookHttpsUrl(env),
      accepts: "POST",
      readOnly: true,
      liveTrading: false,
      note: "Configure this HTTPS URL in the Alchemy Address Activity webhook dashboard.",
    });
    return;
  }

  if (req.method !== "POST") {
    send(res, 405, { error: "method_not_allowed" });
    return;
  }

  const rawBody = await readBody(req);
  if (rawBody === "__TOO_LARGE__") {
    send(res, 413, { error: "body_too_large" });
    return;
  }

  const result = await receiveAlchemyAddressActivityWebhook({
    env,
    method: req.method,
    headers: req.headers as Record<string, string | string[] | undefined>,
    rawBody,
    remoteAddress: req.socket?.remoteAddress || undefined,
  });
  send(res, result.status, result.body);
}

export function configureAlchemyWebhookApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "POST" && req.method !== "GET") {
      next();
      return;
    }
    await handleAlchemyWebhook(req, res, env);
  };
  useApiRoute(server, "/api/alchemy/webhook", middleware);
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
};

type ServerlessResponse = {
  statusCode?: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  await handleAlchemyWebhook(
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
    process.env,
  );
}
