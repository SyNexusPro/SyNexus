import type { IncomingMessage } from "node:http";
import { resolveMembership, type MembershipSnapshot } from "../membership/resolve.js";
import { alexisFeatureBlockedReason, alexisPantheonFeatureEnabled } from "./featureFlag.js";

type Env = Record<string, string | undefined>;

export type AlexisAccess =
  | { ok: true; membership: MembershipSnapshot; scope: "member" | "owner" }
  | { ok: false; status: number; error: string };

/**
 * Alexis Trading Center is included for Pantheon ($20) and authorized owner accounts.
 * Backend enforcement — not frontend-only. Owner scope stays isolated from members.
 * Member surface requires Pantheon + ALEXIS_PANTHEON_ENABLED (defaults on for paper;
 * set false to disable). Live trading remains Olympus hard-off regardless.
 */
export async function requireAlexisAccess(req: IncomingMessage, env: Env): Promise<AlexisAccess> {
  const membership = await resolveMembership(req, env);
  if (!membership.authenticated || !membership.userId) {
    return { ok: false, status: 401, error: "Sign in to open Alexis." };
  }
  if (membership.owner) {
    return { ok: true, membership, scope: "owner" };
  }
  if (membership.tier !== "pantheon") {
    return {
      ok: false,
      status: 403,
      error: "Alexis is included with The Pantheon ($20). Upgrade to open the Trading Center.",
    };
  }
  if (!alexisPantheonFeatureEnabled(env)) {
    return {
      ok: false,
      status: 403,
      error: alexisFeatureBlockedReason(env) || "Alexis is not enabled yet.",
    };
  }
  return { ok: true, membership, scope: "member" };
}
