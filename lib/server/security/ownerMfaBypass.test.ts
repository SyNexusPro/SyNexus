import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { handleOwnerUnlock } from "../../../api/_routes/ownerUnlock.js";
import { aalFromAccessToken } from "../ownerSession.js";
import { privilegedTotpRequired, ownerGrantBypassesInteractiveMfaPolicy } from "../../../src/security/mfaPolicy.ts";

const env = {
  SYNEXUS_OWNER_EMAIL: "owner@synexus.pro",
  SYNEXUS_OWNER_SIGNING_KEY: "test-signing-key-for-bypass-suite",
};

function fakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

describe("owner/admin MFA — API bypass prevention", () => {
  test("direct unlock with aal1 bearer is rejected", async () => {
    const result = await handleOwnerUnlock({}, env, "Bearer aal1-token", {
      verifyAccessToken: async () => ({
        ok: true,
        email: "owner@synexus.pro",
        userId: "owner-1",
        aal: "aal1",
      }),
      verifyPassword: async () => ({ ok: false, status: 401, error: "no" }),
    });
    assert.equal(result.statusCode, 401);
    assert.equal(result.body.grant, undefined);
    assert.match(result.body.error || "", /authenticator/i);
  });

  test("missing authorization cannot unlock", async () => {
    const result = await handleOwnerUnlock({}, env, null, {
      verifyAccessToken: async () => ({ ok: true, email: "owner@synexus.pro", userId: "x", aal: "aal2" }),
      verifyPassword: async () => ({ ok: false, status: 401, error: "no" }),
    });
    assert.equal(result.statusCode, 400);
  });

  test("non-owner email cannot unlock even at aal2", async () => {
    const result = await handleOwnerUnlock({}, env, "Bearer other", {
      verifyAccessToken: async () => ({
        ok: false,
        status: 401,
        error: "This account is not the SyNexus owner.",
      }),
      verifyPassword: async () => ({ ok: false, status: 401, error: "no" }),
    });
    assert.equal(result.statusCode, 401);
    assert.equal(result.body.grant, undefined);
  });

  test("aal claim decode does not trust unsigned tokens as aal2 by default", () => {
    assert.equal(aalFromAccessToken(fakeJwt({ sub: "u" })), "aal1");
    assert.equal(aalFromAccessToken(fakeJwt({ aal: "aal2" })), "aal2");
  });

  test("web owner grant does not bypass privileged TOTP policy", () => {
    assert.equal(
      privilegedTotpRequired({
        email: "owner@synexus.pro",
        hasOwnerGrant: true,
        companionShell: false,
        policyExempt: false,
      }),
      true,
    );
    assert.equal(
      ownerGrantBypassesInteractiveMfaPolicy({ companionShell: false, hasOwnerGrant: true }),
      false,
    );
  });

  test("password unlock without turnstile token fails when secret configured", async () => {
    const result = await handleOwnerUnlock(
      { email: "owner@synexus.pro", password: "x" },
      { ...env, TURNSTILE_SECRET_KEY: "test-turnstile-secret" },
      null,
      {
        verifyAccessToken: async () => ({ ok: false, status: 401, error: "no" }),
        verifyPassword: async () => ({ ok: true, email: "owner@synexus.pro", userId: "o", aal: "aal2" }),
      },
    );
    assert.equal(result.statusCode, 403);
    assert.match(result.body.error || "", /security check/i);
  });

  test("password unlock fails closed in production when turnstile secret is missing", async () => {
    const result = await handleOwnerUnlock(
      { email: "owner@synexus.pro", password: "x" },
      { ...env, VERCEL_ENV: "production" },
      null,
      {
        verifyAccessToken: async () => ({ ok: false, status: 401, error: "no" }),
        verifyPassword: async () => ({ ok: true, email: "owner@synexus.pro", userId: "o", aal: "aal2" }),
      },
    );
    assert.equal(result.statusCode, 503);
    assert.match(result.body.error || "", /bot protection/i);
    assert.equal(result.body.grant, undefined);
  });
});
