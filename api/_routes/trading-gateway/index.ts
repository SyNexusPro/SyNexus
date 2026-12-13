import type { IncomingMessage, ServerResponse } from "node:http";
import { requireGatewayAccess, requireOwnerGatewayAccess } from "../../../lib/server/tradingGateway/access.js";
import {
  authorizeTrading,
  clearEmergencyStop,
  getMemberTradingAuth,
  linkWalletAddress,
  revokeTradingAuth,
} from "../../../lib/server/tradingGateway/memberAuth.js";
import {
  createIntegrationProposal,
  decideProposal,
  disarmVenue,
  listProposals,
  runIsolatedProposalTest,
} from "../../../lib/server/tradingGateway/ownerArm.js";
import { runSimulatedTrade } from "../../../lib/server/tradingGateway/pipeline.js";
import {
  compareVenues,
  gatewayStatusSnapshot,
  listAdapterCatalog,
  listOfficialApiDocs,
  probeAllHealth,
} from "../../../lib/server/tradingGateway/registry.js";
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
  const route = routeOf(req.url);

  // Catalog + docs are Pantheon-gated (same as Alexis) — no secrets in payload.
  if (req.method === "GET" && (route.endsWith("/trading-gateway") || route.endsWith("/trading-gateway/status"))) {
    const access = await requireGatewayAccess(req, env);
    if (!access.ok) return send(res, access.status, { error: access.error });
    const health = await probeAllHealth(env);
    return send(res, 200, {
      ...gatewayStatusSnapshot(env),
      scope: access.scope,
      catalog: listAdapterCatalog(),
      docs: listOfficialApiDocs(),
      health,
      memberAuth: getMemberTradingAuth(access.membership.userId!),
    });
  }

  if (req.method === "GET" && route.endsWith("/trading-gateway/docs")) {
    const access = await requireGatewayAccess(req, env);
    if (!access.ok) return send(res, access.status, { error: access.error });
    return send(res, 200, { docs: listOfficialApiDocs() });
  }

  if (req.method === "POST" && route.endsWith("/trading-gateway/compare")) {
    const access = await requireGatewayAccess(req, env);
    if (!access.ok) return send(res, access.status, { error: access.error });
    const body = await readJson(req);
    const auth = getMemberTradingAuth(access.membership.userId!);
    const comparison = await compareVenues(
      {
        inputMint: String(body.inputMint || "").trim(),
        outputMint: String(body.outputMint || "").trim(),
        amount: String(body.amount || "1000000").trim(),
        preferredVenues: Array.isArray(body.preferredVenues)
          ? body.preferredVenues.map(String)
          : auth.preferences.preferredVenues,
      },
      env,
    );
    return send(res, 200, comparison);
  }

  if (req.method === "POST" && route.endsWith("/trading-gateway/simulate")) {
    const access = await requireGatewayAccess(req, env);
    if (!access.ok) return send(res, access.status, { error: access.error });
    const body = await readJson(req);
    const out = await runSimulatedTrade({
      userId: access.membership.userId!,
      adapterId: String(body.adapterId || "simulate"),
      side: body.side === "sell" ? "sell" : "buy",
      inputMint: String(body.inputMint || "So11111111111111111111111111111111111111112"),
      outputMint: String(body.outputMint || "").trim(),
      amount: String(body.amount || "0.05"),
      paperPractice: body.paperPractice !== false,
      env,
    });
    if (!out.ok) return send(res, out.status, { error: out.error, screening: out.screening ?? null });
    return send(res, 200, out);
  }

  if (req.method === "POST" && route.endsWith("/trading-gateway/auth")) {
    const access = await requireGatewayAccess(req, env);
    if (!access.ok) return send(res, access.status, { error: access.error });
    const body = await readJson(req);
    const action = String(body.action || "");
    const userId = access.membership.userId!;

    if (action === "link_wallet") {
      return send(res, 200, { memberAuth: linkWalletAddress(userId, String(body.walletAddress || "") || null) });
    }
    if (action === "authorize") {
      const wallet = String(body.walletAddress || "").trim();
      if (!wallet) return send(res, 400, { error: "walletAddress is required to authorize trading." });
      const rawPrefs =
        typeof body.preferences === "object" && body.preferences
          ? (body.preferences as Record<string, unknown>)
          : {};
      return send(res, 200, {
        memberAuth: authorizeTrading(userId, {
          walletAddress: wallet,
          preferences: {
            preferredVenues: Array.isArray(rawPrefs.preferredVenues)
              ? rawPrefs.preferredVenues.map(String)
              : undefined,
            maxSlippageBps:
              rawPrefs.maxSlippageBps != null ? Number(rawPrefs.maxSlippageBps) : undefined,
            dailyLossLimitSol:
              rawPrefs.dailyLossLimitSol != null ? Number(rawPrefs.dailyLossLimitSol) : undefined,
            maxTradeSol: rawPrefs.maxTradeSol != null ? Number(rawPrefs.maxTradeSol) : undefined,
          },
          ttlHours: body.ttlHours != null ? Number(body.ttlHours) : 24,
        }),
        reminder: "Authorization is limited, revocable, and separate from merely connecting a wallet.",
      });
    }
    if (action === "revoke") {
      return send(res, 200, { memberAuth: revokeTradingAuth(userId) });
    }
    if (action === "clear_emergency") {
      return send(res, 200, { memberAuth: clearEmergencyStop(userId) });
    }
    return send(res, 400, { error: "action must be link_wallet, authorize, revoke, or clear_emergency." });
  }

  // Owner-only proposal / arm controls
  if (route.includes("/trading-gateway/owner")) {
    const access = await requireOwnerGatewayAccess(req, env);
    if (!access.ok) return send(res, access.status, { error: access.error });

    if (req.method === "GET" && route.endsWith("/trading-gateway/owner/proposals")) {
      return send(res, 200, { proposals: listProposals() });
    }

    if (req.method === "POST" && route.endsWith("/trading-gateway/owner/proposals")) {
      const body = await readJson(req);
      const proposal = createIntegrationProposal({
        adapterId: String(body.adapterId || "").trim(),
        title: String(body.title || "Integration update"),
        reason: String(body.reason || ""),
        proposedChange: String(body.proposedChange || ""),
      });
      const tested = runIsolatedProposalTest(proposal.id);
      return send(res, 200, { proposal: tested });
    }

    if (req.method === "POST" && route.endsWith("/trading-gateway/owner/decide")) {
      const body = await readJson(req);
      const decision = body.decision === "approved" ? "approved" : body.decision === "rejected" ? "rejected" : null;
      if (!decision) return send(res, 400, { error: "decision must be approved or rejected." });
      const proposal = decideProposal(String(body.proposalId || ""), decision, access.membership.userId || "owner");
      if (!proposal) return send(res, 404, { error: "Proposal not found." });
      return send(res, 200, {
        proposal,
        note: "Approval arms venue metadata only. TITAN_GATEWAY_LIVE_ENABLED and ALEXIS_LIVE_TRADING_ENABLED must still be verified separately.",
      });
    }

    if (req.method === "POST" && route.endsWith("/trading-gateway/owner/disarm")) {
      const body = await readJson(req);
      const adapterId = String(body.adapterId || "").trim();
      return send(res, 200, { disarmed: disarmVenue(adapterId), adapterId });
    }
  }

  return send(res, 404, { error: "Not found" });
}

export function configureTradingGatewayApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res) => {
    await dispatch(req, res, env);
  };
  const paths = [
    "/api/trading-gateway",
    "/api/trading-gateway/status",
    "/api/trading-gateway/docs",
    "/api/trading-gateway/compare",
    "/api/trading-gateway/simulate",
    "/api/trading-gateway/auth",
    "/api/trading-gateway/owner/proposals",
    "/api/trading-gateway/owner/decide",
    "/api/trading-gateway/owner/disarm",
  ];
  for (const path of paths) useApiRoute(server, path, middleware);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return dispatch(req, res, process.env);
}
