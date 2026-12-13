import type { IncomingMessage, ServerResponse } from "node:http";
import { alexisOversightSnapshot } from "../../../lib/server/alexis/division/oversight.js";
import { runSpotterCycle, startSpotterMonitor, stopSpotterMonitor } from "../../../lib/server/alexis/division/spotterMonitor.js";
import { probeProviders } from "../../../lib/server/intelligence/providerLayer.js";
import { ownerFromAccessToken } from "../../../lib/server/ownerSession.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function bearerFrom(authorization: string | string[] | undefined): string | null {
  const raw = Array.isArray(authorization) ? authorization[0] : authorization;
  if (!raw) return null;
  const match = raw.match(/^Bearer\s+(\S+)/i);
  return match?.[1]?.trim() || null;
}

export async function handleOwnerIntelligence(
  authorization: string | string[] | undefined,
  env: Env,
  probe: boolean,
  action?: string,
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const token = bearerFrom(authorization);
  if (!token) return { statusCode: 401, body: { error: "Sign in with the owner account." } };
  const owner = await ownerFromAccessToken(token, env);
  if (!owner.ok) return { statusCode: owner.status, body: { error: owner.error } };
  if (action === "start_monitor") startSpotterMonitor(env);
  if (action === "stop_monitor") stopSpotterMonitor();
  if (action === "scan_once") await runSpotterCycle(env);
  if (probe) await probeProviders(env);
  return {
    statusCode: 200,
    body: {
      ok: true,
      guarantee: false,
      simulationOnly: true,
      snapshot: alexisOversightSnapshot(env),
    },
  };
}

function send(
  res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void },
  result: { statusCode: number; body: Record<string, unknown> },
) {
  res.statusCode = result.statusCode;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(result.body));
}

export function configureOwnerIntelligenceApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req: IncomingMessage, res: ServerResponse, next) => {
    if (req.method !== "GET" && req.method !== "POST") {
      next();
      return;
    }
    const url = new URL(req.url ?? "/", "http://localhost");
    let action = "";
    if (req.method === "POST") {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as { action?: string };
        action = String(body.action || "");
      } catch {
        action = "";
      }
    }
    send(res, await handleOwnerIntelligence(req.headers.authorization, env, url.searchParams.get("probe") === "1", action));
  };
  useApiRoute(server, "/api/owner/intelligence", middleware);
}

type ServerlessRequest = {
  method?: string;
  url?: string;
  headers?: { authorization?: string | string[] };
  body?: { action?: string } | string;
};
type ServerlessResponse = {
  status?(statusCode: number): ServerlessResponse;
  json?(body: unknown): void;
  statusCode?: number;
  setHeader?(name: string, value: string): void;
  end?(body?: string): void;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    if (typeof res.status === "function") {
      res.status(405).json?.({ error: "Method not allowed" });
      return;
    }
    res.statusCode = 405;
    res.end?.(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") as { action?: string } : req.body;
  const result = await handleOwnerIntelligence(
    req.headers?.authorization,
    process.env,
    url.searchParams.get("probe") === "1",
    req.method === "POST" ? String(body?.action || "") : "",
  );
  if (typeof res.status === "function") {
    res.status(result.statusCode).json?.(result.body);
    return;
  }
  res.statusCode = result.statusCode;
  res.setHeader?.("Content-Type", "application/json");
  res.end?.(JSON.stringify(result.body));
}
