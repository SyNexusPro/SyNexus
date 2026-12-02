/**
 * Minimal MCP for Cursor read tools against SyNexus live data.
 */
import type { CursorEnv } from "./auth.js";
import { readContent, readErrors, readEvents, readSessions, readUsers } from "./reads.js";

type Rpc = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

const TOOLS = [
  {
    name: "synexus_events",
    description: "List recent SyNexus state-change events (auth, academy, scans, errors).",
    inputSchema: {
      type: "object",
      properties: {
        limit: { type: "number" },
        sinceId: { type: "string" },
        kind: { type: "string" },
      },
    },
  },
  {
    name: "synexus_users",
    description: "Read hashed recent users (no emails, no full ids).",
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
  },
  {
    name: "synexus_sessions",
    description: "Read recent session/auth markers from the process event feed.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "synexus_content",
    description: "Read CrYpt Academy / community content counts.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "synexus_errors",
    description: "Read recent api.error events.",
    inputSchema: { type: "object", properties: { limit: { type: "number" } } },
  },
] as const;

function textResult(id: unknown, payload: unknown, isError = false) {
  return {
    status: 200,
    json: {
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
        isError,
      },
    },
  };
}

export async function dispatchCursorMcp(body: unknown, env: CursorEnv): Promise<{ status: number; json: unknown }> {
  const rpc = body && typeof body === "object" ? (body as Rpc) : {};
  const id = rpc.id ?? null;
  const method = typeof rpc.method === "string" ? rpc.method : "";

  if (method === "initialize") {
    return {
      status: 200,
      json: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "synexus-cursor", version: "1" },
          instructions:
            "Read-only SyNexus live data for Cursor. No trading, no writes, no secrets. Prefer these tools over guessing.",
        },
      },
    };
  }

  if (method === "tools/list") {
    return { status: 200, json: { jsonrpc: "2.0", id, result: { tools: TOOLS } } };
  }

  if (method === "tools/call") {
    const params =
      rpc.params && typeof rpc.params === "object"
        ? (rpc.params as { name?: unknown; arguments?: unknown })
        : {};
    const name = typeof params.name === "string" ? params.name : "";
    const args =
      params.arguments && typeof params.arguments === "object"
        ? (params.arguments as Record<string, unknown>)
        : {};
    try {
      if (name === "synexus_events") {
        return textResult(
          id,
          readEvents(
            typeof args.limit === "number" ? args.limit : 40,
            typeof args.sinceId === "string" ? args.sinceId : null,
            typeof args.kind === "string" ? args.kind : null,
          ),
        );
      }
      if (name === "synexus_users") {
        return textResult(id, await readUsers(env, typeof args.limit === "number" ? args.limit : 25));
      }
      if (name === "synexus_sessions") {
        return textResult(id, readSessions());
      }
      if (name === "synexus_content") {
        return textResult(id, await readContent(env));
      }
      if (name === "synexus_errors") {
        return textResult(id, readErrors(typeof args.limit === "number" ? args.limit : 40));
      }
      return textResult(id, { ok: false, error: "unknown_tool" }, true);
    } catch (err) {
      return textResult(id, { ok: false, error: err instanceof Error ? err.message : "tool_failed" }, true);
    }
  }

  return { status: 200, json: { jsonrpc: "2.0", id, error: { code: -32601, message: "method_not_found" } } };
}
