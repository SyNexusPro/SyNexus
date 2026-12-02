/**
 * GET /api/markets/pulse — top 100 by market cap with minute-grade venue prices.
 * CoinGecko ranks (optional COINGECKO_API_KEY). Binance + Jupiter overlay prices.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import { loadPulseBoard } from "../../../lib/server/markets/pulseBoard.js";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

export async function handleMarketsPulse(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }
  try {
    const { rows, updatedAt, sources } = await loadPulseBoard(process.env);
    sendJson(res, 200, {
      updatedAt,
      count: rows.length,
      sources,
      rows,
    });
  } catch (err) {
    sendJson(res, 502, { error: err instanceof Error ? err.message : "pulse unavailable" });
  }
}

export function configureMarketsPulseApi(server: ViteDevServer): void {
  useApiRoute(server, "/api/markets/pulse", async (req, res, next) => {
    const method = (req as IncomingMessage).method;
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      next();
      return;
    }
    await handleMarketsPulse(req as IncomingMessage, res as ServerResponse);
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleMarketsPulse(req, res);
}
