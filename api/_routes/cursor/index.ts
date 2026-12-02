/**
 * Cursor live-data surface (read-only).
 *
 * GET  /api/cursor/events
 * GET  /api/cursor/users
 * GET  /api/cursor/sessions
 * GET  /api/cursor/content
 * GET  /api/cursor/errors
 * POST /api/cursor/mcp
 *
 * Auth: Authorization: Bearer $CURSOR_READ_TOKEN
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { authorizeCursorRead, type CursorEnv } from "../../../lib/server/cursor/auth.js";
import { recordCursorEvent } from "../../../lib/server/cursor/events.js";
import { dispatchCursorMcp } from "../../../lib/server/cursor/mcp.js";
import { readContent, readErrors, readEvents, readSessions, readUsers } from "../../../lib/server/cursor/reads.js";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer | string) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buf.length;
      if (size > 32_000) {
        reject(new Error("too_large"));
        req.destroy();
        return;
      }
      chunks.push(buf);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function pathOf(req: IncomingMessage): string {
  try {
    return new URL(req.url ?? "/", "http://localhost").pathname.replace(/\/$/, "") || "/";
  } catch {
    return "/";
  }
}

function queryOf(req: IncomingMessage): URLSearchParams {
  try {
    return new URL(req.url ?? "/", "http://localhost").searchParams;
  } catch {
    return new URLSearchParams();
  }
}

async function handleCursor(
  req: IncomingMessage,
  res: ServerResponse,
  env: CursorEnv,
): Promise<void> {
  const auth = authorizeCursorRead(req.headers.authorization, env);
  if (!auth.ok) {
    req.resume();
    send(res, auth.status, { ok: false, error: auth.error, readOnly: true });
    return;
  }

  const path = pathOf(req);
  const q = queryOf(req);

  try {
    if (req.method === "GET" && path.endsWith("/events")) {
      const limit = Number(q.get("limit") || 40);
      const sinceId = q.get("sinceId");
      const kind = q.get("kind");
      send(res, 200, readEvents(limit, sinceId, kind));
      return;
    }
    if (req.method === "GET" && path.endsWith("/users")) {
      send(res, 200, await readUsers(env, Number(q.get("limit") || 25)));
      return;
    }
    if (req.method === "GET" && path.endsWith("/sessions")) {
      send(res, 200, readSessions());
      return;
    }
    if (req.method === "GET" && path.endsWith("/content")) {
      send(res, 200, await readContent(env));
      return;
    }
    if (req.method === "GET" && path.endsWith("/errors")) {
      send(res, 200, readErrors(Number(q.get("limit") || 40)));
      return;
    }
    if (req.method === "POST" && path.endsWith("/mcp")) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(await readBody(req));
      } catch {
        send(res, 400, { ok: false, error: "invalid_json", readOnly: true });
        return;
      }
      const result = await dispatchCursorMcp(parsed, env);
      send(res, result.status, result.json);
      return;
    }
    if (req.method === "GET" && (path.endsWith("/cursor") || path.endsWith("/index"))) {
      send(res, 200, {
        ok: true,
        readOnly: true,
        endpoints: [
          "GET /api/cursor/events",
          "GET /api/cursor/users",
          "GET /api/cursor/sessions",
          "GET /api/cursor/content",
          "GET /api/cursor/errors",
          "POST /api/cursor/mcp",
        ],
        auth: "Authorization: Bearer $CURSOR_READ_TOKEN",
      });
      return;
    }

    req.resume();
    send(res, 404, { ok: false, error: "not_found", readOnly: true });
  } catch (err) {
    recordCursorEvent("api.error", "Cursor read route failed", {
      path,
      message: err instanceof Error ? err.message.slice(0, 120) : "unknown",
    });
    send(res, 500, { ok: false, error: "cursor_read_failed", readOnly: true });
  }
}

export function configureCursorApi(server: ViteDevServer, env: CursorEnv): void {
  const run = async (req: IncomingMessage, res: ServerResponse) => {
    await handleCursor(req, res, env);
  };
  useApiRoute(server, "/api/cursor", run);
  useApiRoute(server, "/api/cursor/events", run);
  useApiRoute(server, "/api/cursor/users", run);
  useApiRoute(server, "/api/cursor/sessions", run);
  useApiRoute(server, "/api/cursor/content", run);
  useApiRoute(server, "/api/cursor/errors", run);
  useApiRoute(server, "/api/cursor/mcp", run);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleCursor(req, res, process.env);
}
