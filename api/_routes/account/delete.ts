import type { IncomingMessage, ServerResponse } from "node:http";
import { deleteAuthenticatedAccount } from "../../../lib/server/account/deletion.js";
import { resolveTitanAuthPlan } from "../../../lib/server/titan/authPlan.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function send(res: Pick<ServerResponse, "statusCode" | "setHeader" | "end">, status: number, body: unknown) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    if (Buffer.concat(chunks).length > 32_768) break;
  }
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function handleAccountDelete(req: IncomingMessage, res: ServerResponse, env: Env): Promise<void> {
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const auth = await resolveTitanAuthPlan(req, env);
  if (!auth.authenticated || !auth.userId) {
    return send(res, 401, { error: "Sign in to delete your account in-app." });
  }
  const body = await readJson(req);
  const confirmPhrase = String(body.confirmPhrase ?? body.confirm ?? "");
  const result = await deleteAuthenticatedAccount(env, {
    userId: auth.userId,
    email: auth.email,
    confirmPhrase,
  });
  if (!result.ok) {
    const status = result.code === "unauthorized" ? 401 : result.code === "invalid" ? 400 : result.code === "misconfigured" ? 503 : 500;
    return send(res, status, { error: result.error, code: result.code });
  }
  return send(res, 200, {
    ok: true,
    deletedUserId: result.deletedUserId,
    purged: result.purged,
    note: result.note,
  });
}

export function configureAccountDeleteApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res) => {
    await handleAccountDelete(req, res, env);
  };
  useApiRoute(server, "/api/account/delete", middleware);
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return handleAccountDelete(req, res, process.env);
}
