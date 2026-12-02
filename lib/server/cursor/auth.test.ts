import assert from "node:assert/strict";
import test from "node:test";
import { authorizeCursorRead, CURSOR_READ_MIN_TOKEN_LENGTH } from "./auth.js";

const KEY = "c".repeat(CURSOR_READ_MIN_TOKEN_LENGTH);

test("cursor read auth fails closed when token is missing or short", () => {
  assert.equal(authorizeCursorRead("Bearer x", {}).status, 503);
  assert.equal(authorizeCursorRead("Bearer x", { CURSOR_READ_TOKEN: "short" }).status, 503);
});

test("cursor read auth rejects bad bearers and accepts the exact token", () => {
  const env = { CURSOR_READ_TOKEN: KEY };
  assert.equal(authorizeCursorRead(undefined, env).status, 401);
  assert.equal(authorizeCursorRead("Bearer nope", env).status, 401);
  const ok = authorizeCursorRead(`Bearer ${KEY}`, env);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.match(ok.keyId, /^[0-9a-f]{16}$/);
});
