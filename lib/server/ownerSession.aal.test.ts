import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { aalFromAccessToken } from "./ownerSession.js";

function fakeJwt(payload: Record<string, unknown>): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${header}.${body}.sig`;
}

describe("aalFromAccessToken", () => {
  test("reads aal2 from JWT payload", () => {
    assert.equal(aalFromAccessToken(fakeJwt({ aal: "aal2", sub: "u1" })), "aal2");
  });

  test("defaults to aal1 when claim missing or token invalid", () => {
    assert.equal(aalFromAccessToken(fakeJwt({ sub: "u1" })), "aal1");
    assert.equal(aalFromAccessToken("not-a-jwt"), "aal1");
  });
});
