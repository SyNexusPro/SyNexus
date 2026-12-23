import crypto from "node:crypto";
import type { IncomingMessage } from "node:http";

type OwnerEnv = Record<string, string | undefined>;

export const OWNER_GRANT_HEADER = "x-synexus-owner-grant";

export function ownerSigningKey(env: OwnerEnv): string {
  return env.SYNEXUS_OWNER_SIGNING_KEY?.trim() || env.SYNEXUS_OWNER_PASSWORD?.trim() || "";
}

function secretEqual(a: string, b: string): boolean {
  const left = crypto.createHash("sha256").update(a).digest();
  const right = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(left, right);
}

export type VerifiedOwnerGrant = {
  email: string;
  expiresAt: number;
  deviceId: string | null;
};

export function signOwnerGrant(
  email: string,
  expiresAt: number,
  env: OwnerEnv,
  deviceId?: string | null,
): string | null {
  const key = ownerSigningKey(env);
  if (!key) return null;
  const did = typeof deviceId === "string" && deviceId.trim() ? deviceId.trim().slice(0, 128) : undefined;
  const signingInput = did ? `${email}:${expiresAt}:${did}` : `${email}:${expiresAt}`;
  const sig = crypto.createHmac("sha256", key).update(signingInput).digest("hex");
  const payload = did ? { e: email, exp: expiresAt, did, sig } : { e: email, exp: expiresAt, sig };
  return Buffer.from(JSON.stringify(payload)).toString("base64url");
}

/** Verify and parse a signed owner grant, including optional device binding. */
export function verifyOwnerGrantRecord(grant: string, env: OwnerEnv): VerifiedOwnerGrant | null {
  const key = ownerSigningKey(env);
  const expectedEmail = env.SYNEXUS_OWNER_EMAIL?.trim().toLowerCase();
  if (!key || !expectedEmail) return null;
  try {
    const parsed = JSON.parse(Buffer.from(grant, "base64url").toString("utf8")) as {
      e?: string;
      exp?: number;
      did?: string;
      sig?: string;
    };
    if (!parsed.e || !parsed.exp || !parsed.sig) return null;
    if (Date.now() > parsed.exp) return null;
    if (!secretEqual(parsed.e.toLowerCase(), expectedEmail)) return null;
    const did = typeof parsed.did === "string" && parsed.did.trim() ? parsed.did.trim() : null;
    const signingInput = did ? `${parsed.e}:${parsed.exp}:${did}` : `${parsed.e}:${parsed.exp}`;
    const expected = crypto.createHmac("sha256", key).update(signingInput).digest("hex");
    if (!secretEqual(parsed.sig, expected)) return null;
    return { email: parsed.e, expiresAt: parsed.exp, deviceId: did };
  } catch {
    return null;
  }
}

/** Returns the owner email when the grant was signed by this server and has not expired. */
export function verifyOwnerGrant(grant: string, env: OwnerEnv): string | null {
  return verifyOwnerGrantRecord(grant, env)?.email ?? null;
}

export function ownerEmailFromRequest(req: IncomingMessage, env: OwnerEnv): string | null {
  const raw = req.headers[OWNER_GRANT_HEADER];
  const grant = Array.isArray(raw) ? raw[0] : raw;
  if (!grant?.trim()) return null;
  return verifyOwnerGrant(grant.trim(), env);
}
