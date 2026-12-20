import type { IncomingMessage, ServerResponse } from "node:http";
import { ownerFromAccessToken } from "../../../lib/server/ownerSession.js";
import {
  advanceOwnerJobs,
  createOwnerJob,
  decideOwnerJob,
  emergencyStopOwnerJobs,
  listOwnerJobsSynced,
  resumeOwnerJobs,
} from "../../../lib/server/heraDeveloper/ownerJobs.js";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function bearer(authorization: string | string[] | undefined): string | null {
  const raw = Array.isArray(authorization) ? authorization[0] : authorization;
  const match = raw?.match(/^Bearer\s+(\S+)/i);
  return match?.[1]?.trim() || null;
}

function routeOf(url: string | undefined): string {
  const parsed = new URL(url ?? "/", "http://localhost");
  return parsed.searchParams.get("__route") || parsed.pathname;
}

async function readJson(req: IncomingMessage & { body?: unknown }): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object") return req.body as Record<string, unknown>;
  const raw = await new Promise<string>((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
  if (!raw.trim()) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

function send(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}

export async function handleOwnerHeraJobs(req: IncomingMessage & { body?: unknown }, res: ServerResponse, env: Env): Promise<void> {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  const token = bearer(req.headers.authorization);
  if (!token) return send(res, 401, { error: "Sign in with the owner account." });
  const owner = await ownerFromAccessToken(token, env);
  if (!owner.ok) return send(res, owner.status, { error: owner.error });

  const route = routeOf(req.url);
  try {
    if (req.method === "GET") {
      await advanceOwnerJobs(env);
      const snapshot = await listOwnerJobsSynced(env, owner.userId);
      return send(res, 200, {
        ok: true,
        halted: snapshot.halted,
        jobs: snapshot.jobs.map((job) => ({
          id: job.id,
          command: job.command,
          kind: job.kind,
          status: job.status,
          progress: job.progress,
          result: job.result,
          requiresApproval: job.requiresApproval,
          approvalKind: job.approvalKind,
          updatedAt: job.updatedAt,
          log: job.log.slice(-8),
        })),
      });
    }

    if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
    const body = await readJson(req);

    if (route.endsWith("/stop")) {
      return send(res, 200, { ok: true, ...emergencyStopOwnerJobs(env) });
    }
    if (route.endsWith("/resume")) {
      return send(res, 200, { ok: true, ...resumeOwnerJobs(env) });
    }
    if (route.endsWith("/decide")) {
      const action = String(body.action ?? "");
      if (action !== "approve" && action !== "reject" && action !== "pause" && action !== "cancel") {
        return send(res, 400, { error: "Choose approve, reject, pause, or cancel." });
      }
      const job = await decideOwnerJob(String(body.jobId ?? ""), action, env);
      if (!job) return send(res, 404, { error: "Job not found." });
      return send(res, 200, { ok: true, job });
    }

    const command = typeof body.command === "string" ? body.command.trim() : "";
    if (!command) return send(res, 400, { error: "A development command is required." });
    const job = await createOwnerJob(owner.userId, command, env);
    return send(res, 200, { ok: true, job });
  } catch {
    return send(res, 500, { error: "Hera development jobs are unavailable." });
  }
}

export function configureOwnerHeraJobsApi(server: ViteDevServer, env: Env): void {
  const paths = [
    "/api/owner/hera/jobs",
    "/api/owner/hera/jobs/decide",
    "/api/owner/hera/jobs/stop",
    "/api/owner/hera/jobs/resume",
  ];
  for (const path of paths) {
    useApiRoute(server, path, async (req, res, next) => {
      if (req.method !== "GET" && req.method !== "POST" && req.method !== "OPTIONS") {
        next();
        return;
      }
      await handleOwnerHeraJobs(req, res, env);
    });
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleOwnerHeraJobs(req, res, process.env);
}
