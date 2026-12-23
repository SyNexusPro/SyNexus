import type { IncomingMessage, ServerResponse } from "node:http";
import { resolveTitanAuthPlan } from "../../../lib/server/titan/authPlan.js";
import { readMembershipRecord } from "../../../lib/server/membership/store.js";
import {
  createStripeCheckoutSession,
  createStripePortalSession,
  processStripeWebhookEvent,
  stripeReadiness,
  verifyStripeWebhookSignature,
  type StripeTier,
  type StripeWebhookEvent,
} from "../../../lib/server/membership/stripeBilling.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function send(res: Pick<ServerResponse, "statusCode" | "setHeader" | "end">, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(JSON.stringify(body));
}

async function readRawBody(req: IncomingMessage, maxBytes = 512_000): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) break;
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function parseJsonSafe(buf: Buffer): Record<string, unknown> {
  if (!buf.length) return {};
  try {
    return JSON.parse(buf.toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function requestOrigin(req: IncomingMessage): string | undefined {
  const origin = req.headers.origin;
  if (typeof origin === "string" && origin.trim()) return origin.trim();
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const proto = req.headers["x-forwarded-proto"] || "https";
  if (typeof host === "string" && host.trim()) {
    return `${Array.isArray(proto) ? proto[0] : proto}://${host.trim()}`;
  }
  return undefined;
}

export async function handleStripeStatus(req: IncomingMessage, res: ServerResponse, env: Env): Promise<void> {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  const readiness = stripeReadiness(env);
  send(res, 200, {
    ok: true,
    ...readiness,
    tiers: {
      next_level: { name: "Next Level", priceUsdMonthly: 10, trialDays: 30 },
      pantheon: { name: "Pantheon", priceUsdMonthly: 20, trialDays: 30 },
    },
  });
}

export async function handleStripeCheckout(req: IncomingMessage, res: ServerResponse, env: Env): Promise<void> {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });

  // Enforce Apple Guideline 3.1.1 server-side: native iOS clients must use Apple In-App Purchase.
  const platformHeader = String(req.headers["x-synexus-platform"] || "").trim().toLowerCase();
  if (platformHeader === "ios") {
    return send(res, 403, {
      code: "ios_requires_apple_iap",
      error: "On iOS, SyNexus subscriptions use Apple In-App Purchase.",
    });
  }

  const auth = await resolveTitanAuthPlan(req, env);
  if (!auth.authenticated || !auth.userId) {
    return send(res, 401, { error: "Sign in to start a subscription." });
  }
  if (auth.owner) {
    return send(res, 409, { error: "Owner accounts already include full Pantheon access." });
  }

  const body = parseJsonSafe(await readRawBody(req, 32_000));
  const rawTier = String(body.tier || "").trim().toLowerCase();
  const tier: StripeTier | null =
    rawTier === "pantheon" || rawTier === "advanced"
      ? "pantheon"
      : rawTier === "next_level" || rawTier === "starter"
        ? "next_level"
        : null;
  if (!tier) {
    return send(res, 400, { error: "Select a valid subscription tier: next_level or pantheon." });
  }

  const record = await readMembershipRecord(env, auth.userId);
  if (record === null) {
    return send(res, 503, { error: "Membership ledger is unavailable. Try again shortly." });
  }

  const result = await createStripeCheckoutSession({
    userId: auth.userId,
    email: auth.email ?? null,
    tier,
    origin: requestOrigin(req),
    record,
    env,
  });

  if (!result.ok) {
    return send(res, result.status, {
      code: result.code,
      error: result.error,
      usePortal: result.usePortal ?? false,
    });
  }
  return send(res, 200, {
    ok: true,
    sessionId: result.sessionId,
    url: result.url,
    trialApplied: result.trialApplied,
    mode: result.mode,
  });
}

export async function handleStripePortal(req: IncomingMessage, res: ServerResponse, env: Env): Promise<void> {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const auth = await resolveTitanAuthPlan(req, env);
  if (!auth.authenticated || !auth.userId) {
    return send(res, 401, { error: "Sign in to manage your subscription." });
  }
  const record = await readMembershipRecord(env, auth.userId);
  if (record === null) {
    return send(res, 503, { error: "Membership ledger is unavailable." });
  }
  const result = await createStripePortalSession({
    stripeCustomerId: record.stripeCustomerId,
    origin: requestOrigin(req),
    env,
  });
  if (!result.ok) {
    return send(res, result.status, { code: result.code, error: result.error });
  }
  return send(res, 200, { ok: true, url: result.url });
}

export async function handleStripeWebhook(req: IncomingMessage, res: ServerResponse, env: Env): Promise<void> {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const webhookSecret = (env.STRIPE_WEBHOOK_SECRET || "").trim();
  if (!webhookSecret) {
    return send(res, 503, { error: "Stripe webhook secret is not configured." });
  }

  const rawBody = await readRawBody(req, 512_000);
  const sigHeader =
    typeof req.headers["stripe-signature"] === "string"
      ? req.headers["stripe-signature"]
      : undefined;

  const sigCheck = verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret);
  if (!sigCheck.valid) {
    return send(res, 401, { error: "Invalid Stripe webhook signature.", reason: sigCheck.reason });
  }

  let event: StripeWebhookEvent;
  try {
    event = JSON.parse(rawBody.toString("utf8")) as StripeWebhookEvent;
  } catch {
    return send(res, 400, { error: "Malformed JSON payload." });
  }

  const outcome = await processStripeWebhookEvent(event, env);
  if (outcome.action === "unavailable") {
    return send(res, 503, { error: "Membership ledger unavailable." });
  }
  if (!outcome.ok && outcome.action === "failed") {
    return send(res, 500, { error: "Failed to persist Stripe webhook event." });
  }
  return send(res, 200, {
    ok: true,
    received: true,
    action: outcome.action,
    eventType: outcome.eventType,
  });
}

function routeOf(url: string | undefined): string {
  const parsed = new URL(url ?? "/", "http://localhost");
  return parsed.searchParams.get("__route") || parsed.pathname;
}

async function dispatch(req: IncomingMessage, res: ServerResponse, env: Env) {
  const route = routeOf(req.url);
  if (route.endsWith("/stripe/checkout")) return handleStripeCheckout(req, res, env);
  if (route.endsWith("/stripe/portal")) return handleStripePortal(req, res, env);
  if (route.endsWith("/stripe/webhook")) return handleStripeWebhook(req, res, env);
  return handleStripeStatus(req, res, env);
}

export function configureStripeMembershipApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res) => {
    await dispatch(req, res, env);
  };
  useApiRoute(server, "/api/membership/stripe/status", middleware);
  useApiRoute(server, "/api/membership/stripe/checkout", middleware);
  useApiRoute(server, "/api/membership/stripe/portal", middleware);
  useApiRoute(server, "/api/membership/stripe/webhook", middleware);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return dispatch(req, res, process.env);
}
