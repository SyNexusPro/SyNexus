import type { IncomingMessage, ServerResponse } from "node:http";
import { advanceOwnerJobs } from "../../../lib/server/heraDeveloper/ownerJobs.js";
import { authorizeCronRequest } from "../../../lib/server/cronGuard.js";

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.statusCode = 405;
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  if (!authorizeCronRequest(req, process.env)) {
    res.statusCode = 401;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "unauthorized" }));
    return;
  }
  const advanced = await advanceOwnerJobs(process.env);
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ ok: true, advanced, deploy: false }));
}
