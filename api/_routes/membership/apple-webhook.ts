import type { IncomingMessage, ServerResponse } from "node:http";
import { webhookAuthorized } from "../../../lib/server/membership/policy.js";
import { applyAppleEntitlementEvent } from "../../../lib/server/membership/appleIap.js";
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
    if (Buffer.concat(chunks).length > 256_000) break;
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * Store entitlement webhook ingress (App Store Server Notifications via adapter, or RevenueCat).
 * Does not enable live purchases by itself — requires secrets + APPLE_IAP_ENABLED.
 */
export async function handleAppleMembershipWebhook(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const secret = (env.APPLE_IAP_WEBHOOK_SECRET || env.REVENUECAT_WEBHOOK_SECRET || "").trim();
  if (!secret) return send(res, 503, { error: "Apple IAP webhook is not configured." });
  const header =
    (typeof req.headers.authorization === "string" && req.headers.authorization) ||
    (typeof req.headers["x-synexus-webhook-secret"] === "string" && req.headers["x-synexus-webhook-secret"]) ||
    undefined;
  if (!webhookAuthorized(header, secret)) return send(res, 401, { error: "Unauthorized webhook." });

  const body = await readJson(req);
  const appUserId = String(body.app_user_id || body.appUserId || body.userId || "").trim();
  const eventId = String(body.id || body.event_id || body.eventId || "").trim();
  if (!appUserId || !eventId) return send(res, 400, { error: "app_user_id and event id are required." });

  const productId = String(body.product_id || body.productId || body.store_product_id || "").trim() || null;
  const statusRaw = String(body.status || body.store_status || "expired").toLowerCase();
  const status =
    statusRaw === "active" || statusRaw === "trialing" || statusRaw === "billing_issue"
      ? (statusRaw as "active" | "trialing" | "billing_issue")
      : statusRaw === "canceled" || statusRaw === "cancelled"
        ? "canceled"
        : "expired";
  const expiresAt = body.expiration_at || body.expires_at || body.expiresAt || null;

  const result = await applyAppleEntitlementEvent(env, {
    eventId,
    appUserId,
    productId,
    status,
    expiresAt: expiresAt ? String(expiresAt) : null,
    eventType: String(body.type || body.event_type || "apple_entitlement"),
    source: String(body.source || "").toLowerCase() === "revenuecat" ? "revenuecat" : "app_store",
  });

  if (result === "unavailable") return send(res, 503, { error: "Membership ledger unavailable." });
  if (result === "failed") return send(res, 400, { error: "Entitlement event rejected." });
  return send(res, 200, { ok: true, result });
}

export function configureAppleMembershipWebhook(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res) => {
    await handleAppleMembershipWebhook(req, res, env);
  };
  useApiRoute(server, "/api/membership/apple-webhook", middleware);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleAppleMembershipWebhook(req, res, process.env);
}
