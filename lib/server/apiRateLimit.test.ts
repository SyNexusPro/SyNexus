import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  AUTH_SENSITIVE_RULE,
  isAuthSensitiveRoute,
  resetApiRateLimits,
  ruleForRoute,
  takeApiRateLimit,
} from "./apiRateLimit.js";

describe("apiRateLimit", () => {
  test("marks owner unlock as auth-sensitive", () => {
    assert.equal(isAuthSensitiveRoute("/api/owner-unlock"), true);
    assert.equal(isAuthSensitiveRoute("/api/owner/olympus"), true);
    assert.equal(isAuthSensitiveRoute("/api/markets/pulse"), false);
    assert.equal(ruleForRoute("/api/owner-unlock"), AUTH_SENSITIVE_RULE);
  });

  test("blocks after the configured limit", () => {
    resetApiRateLimits();
    const key = "test-route:127.0.0.1";
    for (let i = 0; i < AUTH_SENSITIVE_RULE.limit; i += 1) {
      assert.equal(takeApiRateLimit(key, AUTH_SENSITIVE_RULE).ok, true);
    }
    const blocked = takeApiRateLimit(key, AUTH_SENSITIVE_RULE);
    assert.equal(blocked.ok, false);
    if (!blocked.ok) assert.ok(blocked.retryAfterSec >= 1);
  });
});
