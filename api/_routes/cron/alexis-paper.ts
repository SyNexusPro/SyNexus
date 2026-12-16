/**
 * Alexis continuous paper desk cron — Spotter + Myrmidon team + learn.
 * Never arms live trading.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import { authorizeCronRequest } from "../../../lib/server/cronGuard.js";
import { enqueueAndRunPaperDesk } from "../../../lib/server/alexis/jobQueue.js";
import { startAlexisPaperDeskInterval } from "../../../lib/server/alexis/paperDeskLoop.js";
import { startSpotterMonitor } from "../../../lib/server/alexis/division/spotterMonitor.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveLockdownSnapshot } from "../../../lib/server/alexis/liveLockdown.js";

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  if (!authorizeCronRequest(req, process.env)) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "unauthorized" }));
    return;
  }
  const env = process.env;
  startSpotterMonitor(env);
  startAlexisPaperDeskInterval(env);
  const result = await enqueueAndRunPaperDesk(env);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.end(
    JSON.stringify({
      ok: true,
      deploy: false,
      liveHardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
      lockdown: liveLockdownSnapshot(env),
      simulationOnly: true,
      liveTrading: false,
      enqueued: result.enqueued,
      drained: result.drained,
      cycle: {
        sessionsProcessed: result.cycle.sessionsProcessed,
        paperFills: result.cycle.paperFills,
        skipped: result.cycle.skipped,
        lessons: result.cycle.lessons,
        protectedExits: result.cycle.protectedExits,
        teamSamples: result.cycle.team.samples,
        note: result.cycle.note,
      },
    }),
  );
}

export default handle;

export function mountAlexisPaperCron(server: ViteDevServer) {
  useApiRoute(server, "/api/cron/alexis-paper", async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "POST") return next();
    await handle(req, res);
  });
}
