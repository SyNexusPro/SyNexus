import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import { authorizeCronRequest } from "../../../lib/server/cronGuard.js";
import { supabaseAdminFromEnv } from "../../../lib/server/titan/authPlan.js";
import { runWireDesk } from "../../../lib/server/wire/runDesk.js";

type Env = Record<string, string | undefined>;

function authorize(req: IncomingMessage, env: Env): boolean {
  return authorizeCronRequest(req, env, { allowTitanEventSecret: true });
}

export async function handleWireDeskCron(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method !== "GET" && req.method !== "POST") {
    res.statusCode = 405;
    res.end("Method not allowed");
    return;
  }

  if (!authorize(req, env)) {
    res.statusCode = 401;
    res.end(JSON.stringify({ error: "unauthorized" }));
    return;
  }

  const admin = supabaseAdminFromEnv(env);
  if (!admin) {
    res.statusCode = 503;
    res.end(JSON.stringify({ error: "supabase_unavailable" }));
    return;
  }

  try {
    const result = await runWireDesk(admin);
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ok: result.ok,
        desk: "The Wire",
        bots: result.bots.map((bot) => ({
          slug: bot.slug,
          name: bot.displayName,
          beat: bot.beat,
        })),
        candidates: result.candidates,
        posted: result.publish.posted,
        skipped: result.publish.skipped,
        attempted: result.publish.attempted,
        errors: result.publish.errors,
        postedIds: result.publish.postedIds,
      }),
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : "wire_desk_failed" }));
  }
}

export function configureWireDeskCron(server: ViteDevServer, env: Env) {
  useApiRoute(server, "/api/cron/wire-desk", async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "POST") {
      next();
      return;
    }
    await handleWireDeskCron(req, res, env);
  });
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
};

type ServerlessResponse = {
  setHeader(name: string, value: string): void;
  end(body?: string): void;
  statusCode?: number;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  await handleWireDeskCron(
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
    process.env,
  );
}
