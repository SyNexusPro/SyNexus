import type { IncomingMessage, ServerResponse } from "node:http";
import {
  clientKeyFromRequest,
  isAuthSensitiveRoute,
  ruleForRoute,
  takeApiRateLimit,
} from "../lib/server/apiRateLimit.js";
import { applySecurityHeaders } from "../lib/server/httpSecurityHeaders.js";

type ApiHandler = (
  req: IncomingMessage,
  res: ServerResponse,
) => unknown | Promise<unknown>;

// Routes declare narrower req/res types (e.g. Vercel's status/json helpers), so accept any handler shape here.
type RouteModule = { default: (req: never, res: never) => unknown };

const loaders: Record<string, () => Promise<RouteModule>> = {
  "/api/analytics": () => import("./_routes/analytics.js"),
  "/api/community/access": () => import("./_routes/community/access.js"),
  "/api/community/shield": () => import("./_routes/community/shield.js"),
  "/api/membership": () => import("./_routes/membership/index.js"),
  "/api/membership/trial": () => import("./_routes/membership/index.js"),
  "/api/membership/restore": () => import("./_routes/membership/index.js"),
  "/api/membership/apple-webhook": () => import("./_routes/membership/apple-webhook.js"),
  "/api/account/delete": () => import("./_routes/account/delete.js"),
  "/api/alexis": () => import("./_routes/alexis/index.js"),
  "/api/alexis/session": () => import("./_routes/alexis/index.js"),
  "/api/alexis/config": () => import("./_routes/alexis/index.js"),
  "/api/alexis/control": () => import("./_routes/alexis/index.js"),
  "/api/alexis/screen": () => import("./_routes/alexis/index.js"),
  "/api/alexis/legion": () => import("./_routes/alexis/index.js"),
  "/api/alexis/workers": () => import("./_routes/alexis/index.js"),
  "/api/alexis/lockdown": () => import("./_routes/alexis/index.js"),
  "/api/alexis/specialists": () => import("./_routes/alexis/index.js"),
  "/api/alexis/sandbox": () => import("./_routes/alexis/index.js"),
  "/api/alexis/briefing": () => import("./_routes/alexis/index.js"),
  "/api/alexis/paper": () => import("./_routes/alexis/index.js"),
  "/api/alexis/a2a": () => import("./_routes/alexis/index.js"),
  "/api/alexis/observability": () => import("./_routes/alexis/index.js"),
  "/api/alexis/division": () => import("./_routes/alexis/index.js"),
  "/api/alexis/memory": () => import("./_routes/alexis/index.js"),
  "/api/alexis/learn": () => import("./_routes/alexis/index.js"),
  "/api/alexis/desk": () => import("./_routes/alexis/index.js"),
  "/api/alexis/lockdown": () => import("./_routes/alexis/index.js"),
  "/api/alexis/specialists": () => import("./_routes/alexis/index.js"),
  "/api/alexis/sandbox": () => import("./_routes/alexis/index.js"),
  "/api/alexis/briefing": () => import("./_routes/alexis/index.js"),
  "/api/alexis/paper": () => import("./_routes/alexis/index.js"),
  "/api/alexis/a2a": () => import("./_routes/alexis/index.js"),
  "/api/alexis/observability": () => import("./_routes/alexis/index.js"),
  "/api/alexis/division": () => import("./_routes/alexis/index.js"),
  "/api/alexis/memory": () => import("./_routes/alexis/index.js"),
  "/api/alexis/learn": () => import("./_routes/alexis/index.js"),
  "/api/alexis/desk": () => import("./_routes/alexis/index.js"),
  "/api/trading-gateway": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/status": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/docs": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/compare": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/simulate": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/auth": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/owner/proposals": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/owner/decide": () => import("./_routes/trading-gateway/index.js"),
  "/api/trading-gateway/owner/disarm": () => import("./_routes/trading-gateway/index.js"),
  "/api/trade/quote": () => import("./_routes/trade/quote.js"),
  "/api/trade/swap": () => import("./_routes/trade/quote.js"),
  "/api/dashboard": () => import("./_routes/dashboard.js"),
  "/api/markets/pulse": () => import("./_routes/markets/pulse.js"),
  "/api/markets/coin": () => import("./_routes/markets/coin.js"),
  "/api/cron/titan-daily": () => import("./_routes/cron/titan-daily.js"),
  "/api/cron/titan-discovery": () => import("./_routes/cron/titan-discovery.js"),
  "/api/cron/titan-launch-watch": () => import("./_routes/cron/titan-launch-watch.js"),
  "/api/cron/wire-desk": () => import("./_routes/cron/wire-desk.js"),
  "/api/hera/ingest": () => import("./_routes/hera/ingest.js"),
  "/api/hera/intel": () => import("./_routes/hera/intel.js"),
  "/api/hera/mcp": () => import("./_routes/hera/mcp.js"),
  "/api/cursor": () => import("./_routes/cursor/index.js"),
  "/api/cursor/events": () => import("./_routes/cursor/index.js"),
  "/api/cursor/users": () => import("./_routes/cursor/index.js"),
  "/api/cursor/sessions": () => import("./_routes/cursor/index.js"),
  "/api/cursor/content": () => import("./_routes/cursor/index.js"),
  "/api/cursor/errors": () => import("./_routes/cursor/index.js"),
  "/api/cursor/mcp": () => import("./_routes/cursor/index.js"),
  "/api/hera/launch-watch": () => import("./_routes/hera/launch-watch.js"),
  "/api/hera/mind": () => import("./_routes/hera/mind.js"),
  "/api/hera/assist": () => import("./_routes/hera/assist.js"),
  "/api/hera/sentinels": () => import("./_routes/hera/sentinels.js"),
  "/api/hera/live-token": () => import("./_routes/hera/live-token.js"),
  "/api/hera/realtime-session": () => import("./_routes/hera/realtime-session.js"),
  "/api/hera/session": () => import("./_routes/hera/session.js"),
  "/api/hera/stt": () => import("./_routes/hera/stt.js"),
  "/api/hera/tts": () => import("./_routes/hera/tts.js"),
  "/api/hera/voice-stream": () => import("./_routes/hera/voice-stream.js"),
  "/api/invite": () => import("./_routes/invite.js"),
  "/api/ownerUnlock": () => import("./_routes/ownerUnlock.js"),
  "/api/owner-unlock": () => import("./_routes/ownerUnlock.js"),
  "/api/auth/turnstile": () => import("./_routes/auth/turnstile.js"),
  "/api/owner/brief": () => import("./_routes/owner/brief.js"),
  "/api/owner/helius": () => import("./_routes/owner/helius.js"),
  "/api/owner/alchemy": () => import("./_routes/owner/alchemy.js"),
  "/api/owner/integrations": () => import("./_routes/owner/integrations.js"),
  "/api/owner/intelligence": () => import("./_routes/owner/intelligence.js"),
  "/api/owner/hera": () => import("./_routes/owner/hera.js"),
  "/api/owner/hera/thread": () => import("./_routes/owner/hera.js"),
  "/api/owner/hera/push": () => import("./_routes/owner/hera.js"),
  "/api/owner/hera/jobs": () => import("./_routes/owner/heraJobs.js"),
  "/api/owner/hera/jobs/decide": () => import("./_routes/owner/heraJobs.js"),
  "/api/owner/hera/jobs/stop": () => import("./_routes/owner/heraJobs.js"),
  "/api/owner/hera/jobs/resume": () => import("./_routes/owner/heraJobs.js"),
  "/api/cron/hera-jobs": () => import("./_routes/cron/hera-jobs.js"),
  "/api/owner/olympus": () => import("./_routes/owner/olympus.js"),
  "/api/owner/developer/proposals": () => import("./_routes/owner/developer.js"),
  "/api/owner/developer/decision": () => import("./_routes/owner/developer.js"),
  "/api/owner/developer/report": () => import("./_routes/owner/developer.js"),
  "/api/owner/developer/investigate": () => import("./_routes/owner/developer.js"),
  "/api/cron/hera-developer": () => import("./_routes/cron/hera-developer.js"),
  "/api/cron/hera-accuracy": () => import("./_routes/cron/hera-accuracy.js"),
  "/api/cron/alexis-paper": () => import("./_routes/cron/alexis-paper.js"),
  "/api/push/subscribe": () => import("./_routes/push/subscribe.js"),
  "/api/titan/chat": () => import("./_routes/titan/chat.js"),
  "/api/titan/event": () => import("./_routes/titan/event.js"),
  "/api/titan/warm": () => import("./_routes/titan/warm.js"),
  "/api/whale/events": () => import("./_routes/whale/events.js"),
  "/api/whale/poll": () => import("./_routes/whale/poll.js"),
  "/api/whale/webhook": () => import("./_routes/whale/webhook.js"),
  "/api/alchemy/webhook": () => import("./_routes/alchemy/webhook.js"),
  "/api/alchemy/watchlist": () => import("./_routes/alchemy/watchlist.js"),
  "/api/alchemy/wallet": () => import("./_routes/alchemy/wallet.js"),
  "/api/alchemy/member-monitor": () => import("./_routes/alchemy/member-monitor.js"),
};

function normalizePath(pathname: string): string {
  if (pathname.length > 1 && pathname.endsWith("/")) {
    return pathname.slice(0, -1);
  }
  return pathname;
}

function resolveRoute(req: IncomingMessage): string {
  const url = new URL(req.url ?? "/", "http://localhost");
  const fromQuery = url.searchParams.get("__route");
  if (fromQuery) return normalizePath(fromQuery);

  const invoke = req.headers["x-invoke-path"];
  if (typeof invoke === "string" && invoke.startsWith("/api")) {
    return normalizePath(invoke.split("?")[0] ?? invoke);
  }

  const matched = req.headers["x-matched-path"];
  if (typeof matched === "string" && matched.startsWith("/api") && matched !== "/api/gateway") {
    return normalizePath(matched.split("?")[0] ?? matched);
  }

  return normalizePath(url.pathname);
}

export const config = {
  api: { bodyParser: false },
};

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  applySecurityHeaders(res);
  const route = resolveRoute(req);

  if (isAuthSensitiveRoute(route) || route.startsWith("/api/")) {
    const rule = ruleForRoute(route);
    const key = `${route}:${clientKeyFromRequest(req)}`;
    const limited = takeApiRateLimit(key, rule);
    if (!limited.ok) {
      res.statusCode = 429;
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Retry-After", String(limited.retryAfterSec));
      res.end(JSON.stringify({ error: "Too many requests. Try again shortly." }));
      return;
    }
  }

  const load = loaders[route];
  if (!load) {
    res.statusCode = 404;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Not found" }));
    return;
  }
  const mod = await load();
  await (mod.default as ApiHandler)(req, res);
}
