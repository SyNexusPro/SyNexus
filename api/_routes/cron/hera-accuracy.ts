import type { IncomingMessage, ServerResponse } from "node:http";
import { authorizeCronRequest } from "../../../lib/server/cronGuard.js";
import { runHeraAccuracyQuiz } from "../../../lib/server/hera/accuracyQuiz.js";
import { notifyOwnerHera } from "../../../lib/server/owner/heraDirect.js";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function authorize(req: IncomingMessage, env: Env): boolean {
  return authorizeCronRequest(req, env, { allowTitanEventSecret: true });
}

export async function handleHeraAccuracyCron(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method !== "GET" && req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  if (!authorize(req, env)) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "unauthorized" }));
    return;
  }

  try {
    const result = await runHeraAccuracyQuiz(env, { limit: 5, thresholdPct: 99 });
    let notified = false;
    if (!result.ok) {
      const misses = result.rows
        .filter((row) => row.score < 100)
        .map((row) => `${row.id}:${row.grade}`)
        .join(", ");
      notified = await notifyOwnerHera(
        env,
        "Hera accuracy",
        `Daily quiz ${result.accuracyPct}% (need ${result.thresholdPct}%). Misses: ${misses || "none"}.`,
      );
    }
    res.statusCode = result.ok ? 200 : 503;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ok: result.ok,
        accuracyPct: result.accuracyPct,
        thresholdPct: result.thresholdPct,
        model: result.model,
        notified,
        rows: result.rows.map((row) => ({
          id: row.id,
          grade: row.grade,
          score: row.score,
          ms: row.ms,
          error: row.error,
        })),
      }),
    );
  } catch (err) {
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : "accuracy_failed" }));
  }
}

export function configureHeraAccuracyCron(server: ViteDevServer, env: Env) {
  useApiRoute(server, "/api/cron/hera-accuracy", async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "POST") {
      next();
      return;
    }
    await handleHeraAccuracyCron(req, res, env);
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleHeraAccuracyCron(req, res, process.env);
}
