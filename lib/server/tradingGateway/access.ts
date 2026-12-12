/**
 * Pantheon membership gate for the Titan AI Trading Gateway.
 * Reuses the same Alexis entitlement: Pantheon ($20) or owner — no separate bot fee.
 */
import type { IncomingMessage } from "node:http";
import { requireAlexisAccess, type AlexisAccess } from "../alexis/access.js";

export type GatewayAccess = AlexisAccess;

export async function requireGatewayAccess(
  req: IncomingMessage,
  env: Record<string, string | undefined>,
): Promise<GatewayAccess> {
  return requireAlexisAccess(req, env);
}

export async function requireOwnerGatewayAccess(
  req: IncomingMessage,
  env: Record<string, string | undefined>,
): Promise<GatewayAccess> {
  const access = await requireAlexisAccess(req, env);
  if (!access.ok) return access;
  if (access.scope !== "owner" && !access.membership.owner) {
    return {
      ok: false,
      status: 403,
      error: "Only the owner can arm venues or approve live integration proposals.",
    };
  }
  return { ok: true, membership: access.membership, scope: "owner" };
}
