/**
 * POST/GET /api/alchemy/watchlist
 * Hera / Alexis / owner manage Address Activity watch addresses via Alchemy Notify API.
 * Auth: Authorization Bearer SYNEXUS_TITAN_API_KEY (same partner key as Hera intel).
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";
import { authorizeHeraIntel } from "../../../lib/server/hera/partnerAuth.js";
import {
  addAddressToWatchlist,
  removeAddressFromWatchlist,
  watchlistCapabilitySnapshot,
} from "../../../lib/server/alchemy/webhooks/watchlist.js";
import { alchemyWebhookHttpsUrl } from "../../../lib/server/alchemy/webhooks/config.js";

type Env = Record<string, string | undefined>;

function send(
  res: { statusCode: number; setHeader: (n: string, v: string) => void; end: (b?: string) => void },
  status: number,
  body: Record<string, unknown>,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (status === 405) res.setHeader("Allow", "GET, POST");
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage, maxBytes = 32_000): Promise<string> {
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

export async function handleAlchemyWatchlist(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  const auth = authorizeHeraIntel(req.headers.authorization, env);
  if (!auth.ok) {
    send(res, auth.status, { error: auth.error });
    return;
  }

  if (req.method === "GET") {
    send(res, 200, {
      ok: true,
      webhookUrl: alchemyWebhookHttpsUrl(env),
      ...watchlistCapabilitySnapshot(env),
    });
    return;
  }

  if (req.method !== "POST") {
    send(res, 405, { error: "method_not_allowed" });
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

  const action = typeof body.action === "string" ? body.action.trim().toLowerCase() : "add";
  const address = typeof body.address === "string" ? body.address : "";
  const network = typeof body.network === "string" ? body.network : "eth-mainnet";
  const sourceRaw = typeof body.source === "string" ? body.source.trim().toLowerCase() : "hera";
  const source =
    sourceRaw === "alexis" || sourceRaw === "owner" || sourceRaw === "system" ? sourceRaw : "hera";
  const label = typeof body.label === "string" ? body.label.slice(0, 80) : undefined;
  const customerKey = typeof body.customerKey === "string" ? body.customerKey.slice(0, 120) : undefined;

  if (action === "remove") {
    const result = await removeAddressFromWatchlist({ env, network, address });
    send(res, result.ok ? 200 : 400, { ...result, readOnly: true, liveTrading: false });
    return;
  }

  if (action !== "add") {
    send(res, 400, { error: "action_must_be_add_or_remove" });
    return;
  }

  const result = await addAddressToWatchlist({
    env,
    network,
    address,
    source,
    label,
    customerKey,
  });
  send(res, result.ok ? 200 : 400, { ...result, readOnly: true, liveTrading: false });
}

export function configureAlchemyWatchlistApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "POST") {
      next();
      return;
    }
    await handleAlchemyWatchlist(req, res, env);
  };
  useApiRoute(server, "/api/alchemy/watchlist", middleware);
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
  await handleAlchemyWatchlist(
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
    process.env,
  );
}
