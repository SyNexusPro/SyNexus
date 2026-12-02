/**
 * Bearer auth for Cursor read APIs / MCP.
 * Uses CURSOR_READ_TOKEN only. Fails closed when unset or short.
 */
import crypto from "node:crypto";
import { bearerFromAuthorization, bearerMatchesKey } from "../hera/partnerAuth.js";

export const CURSOR_READ_MIN_TOKEN_LENGTH = 32;
const DUMMY_BEARER = "synexus-cursor-read-dummy-bearer";

export type CursorEnv = Record<string, string | undefined>;

export type CursorReadAuth =
  | { ok: true; keyId: string }
  | { ok: false; status: 401 | 503; error: "unauthorized" | "cursor_auth_unconfigured" };

function configuredToken(env: CursorEnv): string {
  const raw = env.CURSOR_READ_TOKEN;
  return typeof raw === "string" ? raw.trim() : "";
}

export function authorizeCursorRead(
  header: string | string[] | undefined,
  env: CursorEnv,
): CursorReadAuth {
  const expected = configuredToken(env);
  if (expected.length < CURSOR_READ_MIN_TOKEN_LENGTH) {
    return { ok: false, status: 503, error: "cursor_auth_unconfigured" };
  }
  const presented = bearerFromAuthorization(header);
  if (presented == null) {
    bearerMatchesKey(DUMMY_BEARER, expected);
    return { ok: false, status: 401, error: "unauthorized" };
  }
  if (!bearerMatchesKey(presented, expected)) {
    return { ok: false, status: 401, error: "unauthorized" };
  }
  const keyId = crypto.createHash("sha256").update(`cursor:${presented}`, "utf8").digest("hex").slice(0, 16);
  return { ok: true, keyId };
}
