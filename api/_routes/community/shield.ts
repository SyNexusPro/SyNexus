import type { IncomingMessage, ServerResponse } from "node:http";
import {
  useApiRoute,
  type ConnectHandler,
  type ViteDevServer,
} from "../viteDevServer.js";
import {
  extractSolanaCandidates,
  extractUrls,
  projectRiskFromIntel,
  scanWireContent,
} from "../../../lib/server/community/heraShield.js";
import { resolveCommunityAccess } from "../../../lib/server/community/access.js";
import { buildHeraIntelReport } from "../../../lib/server/hera/intelReport.js";
import { loadMarketReading, loadSecurityReading } from "../../../lib/server/hera/intelSources.js";

type Env = Record<string, string | undefined>;

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function json(
  res: Pick<ServerResponse, "statusCode" | "setHeader" | "end">,
  status: number,
  body: unknown,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "private, no-store");
  res.end(JSON.stringify(body));
}

async function handleShield(
  req: IncomingMessage,
  res: Pick<ServerResponse, "statusCode" | "setHeader" | "end">,
  env: Env,
) {
  if (req.method === "OPTIONS") {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { error: "method_not_allowed" });
    return;
  }

  const access = await resolveCommunityAccess(req, env);
  if (!access.authorized) {
    json(res, 403, { error: access.reason, authorized: false });
    return;
  }

  let payload: {
    body?: string;
    hasMedia?: boolean;
    mediaKind?: string | null;
    scanProjects?: boolean;
  };
  try {
    payload = JSON.parse(await readBody(req)) as typeof payload;
  } catch {
    json(res, 400, { error: "invalid_json" });
    return;
  }

  const body = typeof payload.body === "string" ? payload.body : "";
  const content = scanWireContent({
    body,
    hasMedia: Boolean(payload.hasMedia),
    mediaKind: payload.mediaKind ?? null,
  });

  const projects = [];
  if (payload.scanProjects !== false && content.verdict !== "block") {
    const mints = extractSolanaCandidates(body);
    for (const mint of mints.slice(0, 2)) {
      try {
        const [market, security] = await Promise.all([
          loadMarketReading(mint),
          loadSecurityReading(mint, env),
        ]);
        const report = buildHeraIntelReport({
          mint,
          market,
          security,
          requestedSymbol: null,
          capturedAtMs: Date.now(),
        });
        projects.push(
          projectRiskFromIntel({
            mint,
            riskBand: report.risk.band,
            summary: report.risk.summary,
            warnings: report.warnings,
            unmeasured: report.risk.unmeasured,
          }),
        );
      } catch {
        projects.push({
          mint,
          advisoryOnly: true as const,
          safetyClearance: false as const,
          scamVerdict: null,
          riskBand: "INSUFFICIENT_DATA",
          summary: "Could not complete a live project scan. Treat as unverified.",
          warnings: [] as string[],
          unmeasured: ["live market", "mint authorities"],
        });
      }
    }
  }

  json(res, 200, {
    ok: true,
    content,
    urls: extractUrls(body),
    projects,
    note: "Hera Shield assessments are advisory only. No cryptocurrency is certified safe.",
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleShield(req, res, process.env as Env);
}

export function configureCommunityShieldApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res, next) => {
    try {
      await handleShield(req, res, env);
    } catch (error) {
      next(error);
    }
  };
  useApiRoute(server, "/api/community/shield", middleware);
}
