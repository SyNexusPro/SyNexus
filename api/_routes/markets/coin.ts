/**
 * GET /api/markets/coin?id=bitcoin | ?chain=solana&contract=<mint>
 * Description + market profile. Ticker-only queries are refused.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import { loadCoinChart, loadCoinProfile } from "../../../lib/server/markets/coinProfile.js";

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

export async function handleMarketsCoin(req: IncomingMessage, res: ServerResponse): Promise<void> {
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
    const url = new URL(req.url ?? "/", "http://localhost");
    const id = url.searchParams.get("id")?.trim() || undefined;
    const chain = url.searchParams.get("chain")?.trim() || undefined;
    const contract = url.searchParams.get("contract")?.trim() || undefined;
    const chart = url.searchParams.get("chart")?.trim() || undefined;
    if (!id && !(chain && contract)) {
      sendJson(res, 400, { error: "Provide id or chain+contract" });
      return;
    }
    if (chart) {
      if (!id) {
        sendJson(res, 400, { error: "Chart requires id" });
        return;
      }
      const { points, days } = await loadCoinChart(id, chart, process.env);
      sendJson(res, 200, { chart: { id, range: chart, days, points } });
      return;
    }
    const profile = await loadCoinProfile({ id, chain, contract }, process.env);
    sendJson(res, 200, { profile });
  } catch (err) {
    sendJson(res, 404, { error: err instanceof Error ? err.message : "coin unavailable" });
  }
}

export function configureMarketsCoinApi(server: ViteDevServer): void {
  useApiRoute(server, "/api/markets/coin", async (req, res, next) => {
    const method = (req as IncomingMessage).method;
    if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
      next();
      return;
    }
    await handleMarketsCoin(req as IncomingMessage, res as ServerResponse);
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleMarketsCoin(req, res);
}
