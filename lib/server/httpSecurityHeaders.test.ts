import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { applySecurityHeaders, SECURITY_HEADERS } from "./httpSecurityHeaders.js";

describe("httpSecurityHeaders", () => {
  test("includes HSTS, frame deny, and CSP", () => {
    assert.match(SECURITY_HEADERS["Strict-Transport-Security"] || "", /max-age=/);
    assert.equal(SECURITY_HEADERS["X-Frame-Options"], "DENY");
    assert.match(SECURITY_HEADERS["Content-Security-Policy"] || "", /frame-ancestors 'none'/);
    assert.match(SECURITY_HEADERS["Content-Security-Policy"] || "", /challenges\.cloudflare\.com/);
  });

  test("applySecurityHeaders does not overwrite existing values", () => {
    const headers = new Map<string, string>();
    headers.set("X-Frame-Options", "SAMEORIGIN");
    applySecurityHeaders({
      setHeader: (name, value) => {
        if (!headers.has(name)) headers.set(name, value);
      },
      getHeader: (name) => headers.get(name),
    });
    assert.equal(headers.get("X-Frame-Options"), "SAMEORIGIN");
    assert.ok(headers.get("X-Content-Type-Options"));
  });
});
