import type { IncomingMessage, ServerResponse } from "node:http";
import { buildSentinelMonitor } from "../../../lib/server/hera/sentinelMonitor.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function send(res: Pick<ServerResponse, "statusCode" | "setHeader" | "end">, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, max-age=15");
  res.end(JSON.stringify(body));
}

export async function handleHeraSentinels(req: IncomingMessage, res: ServerResponse, env: Env): Promise<void> {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  try {
    const snapshot = await buildSentinelMonitor(env);
    return send(res, 200, snapshot);
  } catch (error) {
    return send(res, 500, {
      error: error instanceof Error ? error.message : "sentinel monitor failed",
    });
  }
}

export function configureHeraSentinelsApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res) => {
    await handleHeraSentinels(req, res, env);
  };
  useApiRoute(server, "/api/hera/sentinels", middleware);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleHeraSentinels(req, res, process.env);
}
