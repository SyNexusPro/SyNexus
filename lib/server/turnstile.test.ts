import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { turnstileConfigured, verifyTurnstileToken } from "./turnstile.js";

describe("turnstile", () => {
  test("skips when secret is unset", async () => {
    const result = await verifyTurnstileToken(undefined, {});
    assert.equal(result.ok, true);
    if (result.ok) assert.equal(result.skipped, true);
    assert.equal(turnstileConfigured({}), false);
  });

  test("rejects empty token when secret is configured", async () => {
    const result = await verifyTurnstileToken("", { TURNSTILE_SECRET_KEY: "test-secret" });
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.error, /security check/i);
  });
});
