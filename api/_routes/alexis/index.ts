import type { IncomingMessage, ServerResponse } from "node:http";
import { requireAlexisAccess } from "../../../lib/server/alexis/access.js";
import { alexisPantheonFeatureEnabled } from "../../../lib/server/alexis/featureFlag.js";
import { legionStatus, listProposals } from "../../../lib/server/alexis/myrmidon/orchestrator.js";
import {
  controlAlexisSession,
  getOrCreateAlexisSession,
  screenAlexisTrade,
  updateAlexisSession,
  type AlexisMode,
  type CustomerTradingRules,
} from "../../../lib/server/alexis/sessions.js";
import { workerRuntimeSnapshot } from "../../../lib/server/alexis/workers/runtime.js";
import { buildMyrmidonHealthSnapshot } from "../../../lib/server/alexis/myrmidon/health.js";
import { persistenceMode, saveAlexisSettings } from "../../../lib/server/alexis/persistence.js";
import { hydrateAlexisSessionFromDb } from "../../../lib/server/alexis/sessions.js";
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

function routeOf(url: string | undefined): string {
  const parsed = new URL(url ?? "/", "http://localhost");
  return parsed.searchParams.get("__route") || parsed.pathname;
}

async function dispatch(req: IncomingMessage, res: ServerResponse, env: Env) {
  const access = await requireAlexisAccess(req, env);
  if (!access.ok) return send(res, access.status, { error: access.error });

  const { membership, scope } = access;
  const userId = membership.userId!;
  const route = routeOf(req.url);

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
        liveAutomatedTrading: session.engine.liveEnabled,
        hardMaxExposurePct: 50,
      },
    });
  }

  if (req.method === "GET" && route.endsWith("/alexis/legion")) {
    return send(res, 200, {
      ...legionStatus(),
      health: buildMyrmidonHealthSnapshot(),
      openProposals: listProposals(userId).slice(0, 20),
    });
  }

  if (req.method === "GET" && route.endsWith("/alexis/workers")) {
    return send(res, 200, workerRuntimeSnapshot(env));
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
      tradingAuthorized: session.mode !== "paper" && session.status === "running",
      emergencyStop: Boolean(session.customerRules?.emergencyStop) || session.status === "emergency_stop",
    });
    return send(res, 200, { session, persistence: persistenceMode(env) });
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
    return send(res, 200, { session });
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
    });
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
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return dispatch(req, res, process.env);
}
