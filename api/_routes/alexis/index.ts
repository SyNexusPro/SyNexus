import type { IncomingMessage, ServerResponse } from "node:http";
import { requireAlexisAccess } from "../../../lib/server/alexis/access.js";
import { alexisPantheonFeatureEnabled } from "../../../lib/server/alexis/featureFlag.js";
import { buildAlexisBriefing } from "../../../lib/server/alexis/intelligence.js";
import { liveLockdownSnapshot } from "../../../lib/server/alexis/liveLockdown.js";
import { listA2A, paperQualifyHandoff, sendA2A } from "../../../lib/server/alexis/myrmidon/a2a.js";
import { legionStatus, listProposals } from "../../../lib/server/alexis/myrmidon/orchestrator.js";
import { inspectAllSpecialists } from "../../../lib/server/alexis/myrmidon/specialists.js";
import {
  controlAlexisSession,
  getOrCreateAlexisSession,
  screenAlexisTrade,
  updateAlexisSession,
  type AlexisMode,
  type CustomerTradingRules,
} from "../../../lib/server/alexis/sessions.js";
import { executePaperTrade } from "../../../lib/server/alexis/paperEngine.js";
import { workerRuntimeSnapshot } from "../../../lib/server/alexis/workers/runtime.js";
import { buildMyrmidonHealthSnapshot } from "../../../lib/server/alexis/myrmidon/health.js";
import { persistenceMode, saveAlexisSettings } from "../../../lib/server/alexis/persistence.js";
import { alexisOversightSnapshot } from "../../../lib/server/alexis/division/oversight.js";
import { runSpotterCycle, startSpotterMonitor, stopSpotterMonitor } from "../../../lib/server/alexis/division/spotterMonitor.js";
import { hydrateAlexisSessionFromDb } from "../../../lib/server/alexis/sessions.js";
import { buildSandboxCatalog } from "../../../lib/server/tradingGateway/sandboxCatalog.js";
import { alexisObservabilitySnapshot } from "../../../lib/server/alexis/observability.js";
import { routeAlexisModel } from "../../../lib/server/alexis/modelRouter.js";
import { recallAgentMemory } from "../../../lib/server/alexis/agentMemory.js";
import { recordPaperLesson, summarizeCustomerLearning } from "../../../lib/server/alexis/learning.js";
import {
  paperDeskLoopStatus,
  runAlexisPaperDeskCycle,
  startAlexisPaperDeskInterval,
  stopAlexisPaperDeskInterval,
} from "../../../lib/server/alexis/paperDeskLoop.js";
import { enqueueAlexisJob } from "../../../lib/server/alexis/jobQueue.js";
import { teamLearningSnapshot } from "../../../lib/server/alexis/teamLearningStore.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function send(res: Pick<ServerResponse, "statusCode" | "setHeader" | "end">, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function routeOf(url: string | undefined, originalUrl?: string): string {
  const parsed = new URL(originalUrl || url || "/", "http://localhost");
  return parsed.searchParams.get("__route") || parsed.pathname;
}

async function dispatch(req: IncomingMessage, res: ServerResponse, env: Env) {
  const access = await requireAlexisAccess(req, env);
  if (!access.ok) return send(res, access.status, { error: access.error });

  const { membership, scope } = access;
  const userId = membership.userId!;
  const route = routeOf(req.url, (req as IncomingMessage & { originalUrl?: string }).originalUrl);
  const lockdown = liveLockdownSnapshot(env);

  if (req.method === "GET" && (route.endsWith("/alexis") || route.endsWith("/alexis/session"))) {
    await hydrateAlexisSessionFromDb(userId, scope, env);
    const session = getOrCreateAlexisSession(userId, scope, env);
    return send(res, 200, {
      persistence: persistenceMode(env),
      included: true,
      pantheon: membership.tier === "pantheon" || membership.owner,
      separateBotSubscription: false,
      pantheonPriceUsd: 20,
      featureEnabled: alexisPantheonFeatureEnabled(env) || scope === "owner",
      scope,
      session,
      simulationOnly: true,
      lockdown,
      performance: {
        realizedPnlSol: session.realizedPnlSol,
        unrealizedPnlSol: session.openPnlSol,
        feesPaidSol: session.feesPaidSol,
        disclaimer: "Past or simulated results do not guarantee future profits or win rates.",
      },
      security: {
        storesSeeds: false,
        storesPrivateKeys: false,
        ownerIsolated: true,
        liveAutomatedTrading: false,
        hardMaxExposurePct: 50,
        olympusHardOff: true,
      },
    });
  }

  if (req.method === "GET" && route.endsWith("/alexis/lockdown")) {
    return send(res, 200, { lockdown, simulationOnly: true });
  }

  if (req.method === "GET" && route.endsWith("/alexis/legion")) {
    return send(res, 200, {
      ...legionStatus(),
      health: buildMyrmidonHealthSnapshot(),
      specialists: inspectAllSpecialists(),
      openProposals: listProposals(userId).slice(0, 20),
      lockdown,
      simulationOnly: true,
    });
  }

  if (req.method === "GET" && route.endsWith("/alexis/specialists")) {
    return send(res, 200, { ...inspectAllSpecialists(), lockdown, simulationOnly: true });
  }

  if (req.method === "GET" && route.endsWith("/alexis/workers")) {
    return send(res, 200, workerRuntimeSnapshot(env));
  }

  if (req.method === "GET" && route.endsWith("/alexis/sandbox")) {
    return send(res, 200, buildSandboxCatalog(env));
  }

  if (req.method === "GET" && route.endsWith("/alexis/a2a")) {
    return send(res, 200, { messages: listA2A(userId), simulationOnly: true });
  }

  if (req.method === "POST" && route.endsWith("/alexis/briefing")) {
    const body = await readJson(req);
    const session = getOrCreateAlexisSession(userId, scope, env);
    const briefing = await buildAlexisBriefing({
      question: body.question ? String(body.question) : undefined,
      mint: body.mint ? String(body.mint) : null,
      rules: session.customerRules,
      simulatedWalletSol: body.simulatedWalletSol != null ? Number(body.simulatedWalletSol) : session.risk.budgetSol,
      env,
    });
    return send(res, 200, { briefing, simulationOnly: true });
  }

  if (req.method === "POST" && route.endsWith("/alexis/config")) {
    const body = await readJson(req);
    const mode = body.mode as AlexisMode | undefined;
    const session = updateAlexisSession(
      userId,
      {
        mode: mode === "paper" || mode === "approval" || mode === "automated" ? mode : undefined,
        risk: typeof body.risk === "object" && body.risk ? (body.risk as Record<string, unknown>) : undefined,
        customerRules:
          typeof body.customerRules === "object" && body.customerRules
            ? (body.customerRules as Partial<CustomerTradingRules>)
            : undefined,
        setupStep: body.setupStep != null ? Number(body.setupStep) : undefined,
      },
      env,
      scope,
    );
    void saveAlexisSettings(env, {
      userId,
      customerRules: session.customerRules as unknown as Record<string, unknown>,
      setupStep: session.setupStep ?? 1,
      tradingAuthorized: false,
      emergencyStop: Boolean(session.customerRules?.emergencyStop) || session.status === "emergency_stop",
    });
    return send(res, 200, { session, persistence: persistenceMode(env), lockdown, simulationOnly: true });
  }

  if (req.method === "POST" && route.endsWith("/alexis/control")) {
    const body = await readJson(req);
    const action = String(body.action || "");
    if (!["start", "pause", "emergency_stop", "stop"].includes(action)) {
      return send(res, 400, { error: "action must be start, pause, emergency_stop, or stop." });
    }
    const session = controlAlexisSession(
      userId,
      action as "start" | "pause" | "emergency_stop" | "stop",
      env,
      scope,
    );
    let desk = paperDeskLoopStatus();
    if (action === "start") {
      // Arm continuous paper desk + Myrmidon learning (live stays hard-off).
      startSpotterMonitor(env);
      startAlexisPaperDeskInterval(env);
      await enqueueAlexisJob(env, {
        userId,
        kind: "paper_desk_cycle",
        payload: { reason: "session_start", simulationOnly: true },
      });
      const cycle = await runAlexisPaperDeskCycle(env);
      desk = paperDeskLoopStatus();
      return send(res, 200, {
        session,
        lockdown,
        simulationOnly: true,
        liveTrading: false,
        desk,
        teamLearning: teamLearningSnapshot(),
        cycle: {
          paperFills: cycle.paperFills,
          lessons: cycle.lessons,
          sessionsProcessed: cycle.sessionsProcessed,
          note: cycle.note,
        },
      });
    }
    if (action === "stop" || action === "emergency_stop") {
      stopAlexisPaperDeskInterval();
      stopSpotterMonitor();
      desk = paperDeskLoopStatus();
    }
    return send(res, 200, { session, lockdown, simulationOnly: true, liveTrading: false, desk });
  }

  if (req.method === "GET" && route.endsWith("/alexis/desk")) {
    return send(res, 200, {
      desk: paperDeskLoopStatus(),
      teamLearning: teamLearningSnapshot(),
      workers: workerRuntimeSnapshot(env),
      lockdown,
      simulationOnly: true,
      liveTrading: false,
    });
  }

  if (req.method === "POST" && route.endsWith("/alexis/desk")) {
    const body = await readJson(req);
    const action = String(body.action || "cycle");
    if (action === "start") {
      startSpotterMonitor(env);
      startAlexisPaperDeskInterval(env);
      const cycle = await runAlexisPaperDeskCycle(env);
      return send(res, 200, {
        desk: paperDeskLoopStatus(),
        teamLearning: teamLearningSnapshot(),
        cycle,
        lockdown,
        simulationOnly: true,
        liveTrading: false,
      });
    }
    if (action === "stop") {
      stopAlexisPaperDeskInterval();
      stopSpotterMonitor();
      return send(res, 200, { desk: paperDeskLoopStatus(), lockdown, simulationOnly: true, liveTrading: false });
    }
    if (action === "cycle") {
      const cycle = await runAlexisPaperDeskCycle(env);
      return send(res, 200, {
        desk: paperDeskLoopStatus(),
        teamLearning: teamLearningSnapshot(),
        cycle,
        lockdown,
        simulationOnly: true,
        liveTrading: false,
      });
    }
    return send(res, 400, { error: "action must be start, stop, or cycle." });
  }

  if (req.method === "POST" && route.endsWith("/alexis/screen")) {
    const body = await readJson(req);
    const result = await screenAlexisTrade(
      userId,
      {
        mint: String(body.mint || ""),
        symbol: body.symbol ? String(body.symbol) : undefined,
        amountSol: body.amountSol != null ? Number(body.amountSol) : undefined,
        platformId: body.platformId ? String(body.platformId) : undefined,
      },
      env,
      scope,
    );
    return send(res, result.allowed ? 200 : 422, {
      allowed: result.allowed,
      detail: result.detail,
      session: result.session,
      lockdown,
      simulationOnly: true,
    });
  }

  if (req.method === "POST" && route.endsWith("/alexis/paper")) {
    const body = await readJson(req);
    const session = getOrCreateAlexisSession(userId, scope, env);
    const fill = await executePaperTrade({
      env,
      userId,
      mint: String(body.mint || ""),
      amountSol: body.amountSol != null ? Number(body.amountSol) : 0.05,
      rules: session.customerRules,
      simulatedWalletSol: body.simulatedWalletSol != null ? Number(body.simulatedWalletSol) : session.risk.budgetSol,
      platformId: body.platformId ? String(body.platformId) : "simulate",
    });
    return send(res, fill.status === "paper_fill" ? 200 : 422, { fill, lockdown, simulationOnly: true });
  }

  if (req.method === "GET" && route.endsWith("/alexis/observability")) {
    return send(res, 200, alexisObservabilitySnapshot(env));
  }

  if (req.method === "GET" && route.endsWith("/alexis/division")) {
    return send(res, 200, { snapshot: alexisOversightSnapshot(env), simulationOnly: true, lockdown });
  }

  if (req.method === "POST" && route.endsWith("/alexis/division")) {
    const body = await readJson(req);
    const action = String(body.action || "");
    if (action === "start_monitor") startSpotterMonitor(env);
    else if (action === "stop_monitor") stopSpotterMonitor();
    else if (action === "scan_once") await runSpotterCycle(env);
    else return send(res, 400, { error: "action must be start_monitor, stop_monitor, or scan_once." });
    return send(res, 200, { snapshot: alexisOversightSnapshot(env), simulationOnly: true, lockdown });
  }

  if (req.method === "GET" && route.endsWith("/alexis/memory")) {
    return send(res, 200, {
      memories: recallAgentMemory(userId),
      learning: summarizeCustomerLearning(userId),
      simulationOnly: true,
    });
  }

  if (req.method === "POST" && route.endsWith("/alexis/learn")) {
    const body = await readJson(req);
    const lesson = await recordPaperLesson({
      env,
      userId,
      topic: String(body.topic || "paper"),
      lesson: String(body.lesson || ""),
      source: (["paper_fill", "skip", "veto", "qualify_idle", "aegis_block", "hera_report"].includes(String(body.source))
        ? String(body.source)
        : "paper_fill") as "paper_fill" | "skip" | "veto" | "qualify_idle" | "aegis_block" | "hera_report",
      agentId: body.agentId ? String(body.agentId) : undefined,
    });
    return send(res, 200, { lesson, route: routeAlexisModel("learning_summary", env), simulationOnly: true });
  }

  if (req.method === "POST" && route.endsWith("/alexis/a2a")) {
    const body = await readJson(req);
    if (body.paperQualify) {
      const messages = await paperQualifyHandoff(env, userId, String(body.mint || "So11111111111111111111111111111111111111112"));
      return send(res, 200, { messages, simulationOnly: true });
    }
    const result = await sendA2A(env, {
      userId,
      fromAgentId: String(body.fromAgentId || "D10-W01"),
      toAgentId: String(body.toAgentId || "hera"),
      kind: (["intel", "veto", "qualify", "capital", "exit", "audit", "command"].includes(String(body.kind))
        ? String(body.kind)
        : "intel") as "intel" | "veto" | "qualify" | "capital" | "exit" | "audit" | "command",
      body: String(body.body || ""),
    });
    return send(res, 200, { ...result, simulationOnly: true });
  }

  return send(res, 404, { error: "Not found" });
}

export function configureAlexisApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res) => {
    await dispatch(req, res, env);
  };
  useApiRoute(server, "/api/alexis", middleware);
  useApiRoute(server, "/api/alexis/session", middleware);
  useApiRoute(server, "/api/alexis/config", middleware);
  useApiRoute(server, "/api/alexis/control", middleware);
  useApiRoute(server, "/api/alexis/screen", middleware);
  useApiRoute(server, "/api/alexis/legion", middleware);
  useApiRoute(server, "/api/alexis/workers", middleware);
  useApiRoute(server, "/api/alexis/lockdown", middleware);
  useApiRoute(server, "/api/alexis/specialists", middleware);
  useApiRoute(server, "/api/alexis/sandbox", middleware);
  useApiRoute(server, "/api/alexis/briefing", middleware);
  useApiRoute(server, "/api/alexis/paper", middleware);
  useApiRoute(server, "/api/alexis/a2a", middleware);
  useApiRoute(server, "/api/alexis/observability", middleware);
  useApiRoute(server, "/api/alexis/division", middleware);
  useApiRoute(server, "/api/alexis/memory", middleware);
  useApiRoute(server, "/api/alexis/learn", middleware);
  useApiRoute(server, "/api/alexis/desk", middleware);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return dispatch(req, res, process.env);
}
