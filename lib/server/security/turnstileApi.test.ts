import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { handleTurnstileVerify } from "../../../api/_routes/auth/turnstile.js";

describe("POST /api/auth/turnstile", () => {
  test("rejects empty token when secret is configured", async () => {
    const result = await handleTurnstileVerify(
      {},
      { TURNSTILE_SECRET_KEY: "test-secret", NODE_ENV: "test" },
    );
    assert.equal(result.statusCode, 403);
    assert.equal(result.body.ok, undefined);
  });

  test("rejects accidental VITE_ secret configuration", async () => {
    const result = await handleTurnstileVerify(
      { turnstileToken: "token" },
      { VITE_TURNSTILE_SECRET_KEY: "leaked", TURNSTILE_SECRET_KEY: "ok" },
    );
    assert.equal(result.statusCode, 503);
    assert.match(result.body.error || "", /VITE_TURNSTILE_SECRET_KEY/);
  });

  test("fails closed in production when secret is missing", async () => {
    const result = await handleTurnstileVerify(
      { turnstileToken: "anything" },
      { VERCEL_ENV: "production" },
    );
    assert.equal(result.statusCode, 503);
  });
});
