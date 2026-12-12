/**
 * POST /api/alchemy/member-monitor
 * Authenticated SyNexus members: connect/disconnect public wallets onto shared Alchemy
 * Address Activity webhooks (scalable — not one webhook per wallet).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";
import { resolveMembership } from "../../../lib/server/membership/resolve.js";
import {
  onMemberWalletConnect,
  onMemberWalletDisconnect,
} from "../../../lib/server/alchemy/webhooks/memberMonitor.js";

type Env = Record<string, string | undefined>;

function send(
  res: { statusCode: number; setHeader: (n: string, v: string) => void; end: (b?: string) => void },
  status: number,
  body: Record<string, unknown>,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (status === 405) res.setHeader("Allow", "POST");
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, maxBytes = 16_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c) => {
      const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
      size += buf.length;
      if (size > maxBytes) {
        resolve("__TOO_LARGE__");
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

export async function handleAlchemyMemberMonitor(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method !== "POST") {
    send(res, 405, { error: "method_not_allowed" });
    return;
  }

  const membership = await resolveMembership(req, env);
  if (!membership.authenticated || !membership.userId) {
    send(res, 401, { error: "authentication_required", note: "Sign in to sync wallet monitoring." });
    return;
  }

  const raw = await readBody(req);
  if (raw === "__TOO_LARGE__") {
    send(res, 413, { error: "body_too_large" });
    return;
  }
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    send(res, 400, { error: "invalid_json" });
    return;
  }

  const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "";
  const address = typeof body.address === "string" ? body.address.trim() : "";
  if (!address) {
    send(res, 400, { error: "address_required" });
    return;
  }

  if (action === "disconnect") {
    const result = await onMemberWalletDisconnect({
      env,
      userId: membership.userId,
      address,
    });
    send(res, result.ok ? 200 : 400, { ...result });
    return;
  }

  if (action !== "connect") {
    send(res, 400, { error: "action_must_be_connect_or_disconnect" });
    return;
  }

  const result = await onMemberWalletConnect({
    env,
    userId: membership.userId,
    address,
    networkHint: typeof body.network === "string" ? body.network : undefined,
  });
  send(res, result.ok || result.persisted ? 200 : 400, { ...result });
}

export function configureAlchemyMemberMonitorApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "POST") {
      next();
      return;
    }
    await handleAlchemyMemberMonitor(req, res, env);
  };
  useApiRoute(server, "/api/alchemy/member-monitor", middleware);
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};

type ServerlessResponse = {
  statusCode?: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  await handleAlchemyMemberMonitor(
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
    process.env,
  );
}
