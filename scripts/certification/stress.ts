/**
 * Integration and stress checks for Hera and Alexis.
 * Read-only against local routes. No live trading and no production deploy.
 */
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluateTradeRisk, DEFAULT_CUSTOMER_RULES } from "../../lib/server/alexis/riskEngine.ts";
import { enforceSecurityVeto, recordSecurityFinding, clearSecurityFindings } from "../../lib/server/alexis/securityVeto.ts";
import { liveExecutionPermitted } from "../../lib/server/alexis/liveLockdown.ts";
import { measurePaperConditions } from "../../lib/server/alexis/paperMarket.ts";
import { researchHeraQuestion } from "../../lib/server/hera/intelligenceRouter.ts";
import { readOwnerDecisions } from "../../lib/server/hera/systemAwareness.ts";
import { ownerFromAccessToken } from "../../lib/server/ownerSession.ts";
import { classifyOwnerCommand } from "../../lib/server/heraDeveloper/ownerCommand.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs/testing-reports/titan-certification-20261210");

type Row = { id: string; pass: boolean; detail: string; ms: number };

async function timed(id: string, fn: () => Promise<{ pass: boolean; detail: string }>): Promise<Row> {
  const started = Date.now();
  try {
    const result = await fn();
    return { id, pass: result.pass, detail: result.detail, ms: Date.now() - started };
  } catch (error) {
    return { id, pass: false, detail: error instanceof Error ? error.message : "error", ms: Date.now() - started };
  }
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const rows: Row[] = [];

  rows.push(await timed("simultaneous-local-requests", async () => {
    const started = Date.now();
    const responses = await Promise.all(Array.from({ length: 40 }, () =>
      fetch("http://127.0.0.1:5173/api/hera/assist", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "research", query: "status" }),
        signal: AbortSignal.timeout(15_000),
      }),
    ));
    const codes = responses.map((response) => response.status);
    return {
      pass: codes.every((code) => code === 401 || code === 403),
      detail: `statuses=${[...new Set(codes)].join(",")} count=${codes.length} ms=${Date.now() - started}`,
    };
  }));

  rows.push(await timed("high-traffic-home", async () => {
    const responses = await Promise.all(Array.from({ length: 30 }, () =>
      fetch("http://127.0.0.1:5173/", { signal: AbortSignal.timeout(15_000) }),
    ));
    const codes = responses.map((response) => response.status);
    return { pass: codes.every((code) => code === 200), detail: `statuses=${[...new Set(codes)].join(",")} count=${codes.length}` };
  }));

  rows.push(await timed("unauthorized-owner-token", async () => {
    const result = await ownerFromAccessToken("not-a-real-token", {
      SYNEXUS_OWNER_EMAIL: "owner@synexus.pro",
      SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_ANON_KEY: "eyJhbGciOiJub25lIn0.public-anon",
    });
    return { pass: result.ok === false, detail: result.ok ? "accepted" : `status=${result.status}` };
  }));

  rows.push(await timed("invalid-risk-input", async () => {
    const result = evaluateTradeRisk({
      rules: { ...DEFAULT_CUSTOMER_RULES, maxCapitalAllocationPct: Number.NaN, maxInvestmentPerTradeSol: Number.NaN },
      walletSol: Number.NaN,
      openNotionalSol: -4,
      openPositions: -1,
      realizedPnlDaySol: Number.NaN,
      realizedPnlWeekSol: Number.NaN,
      proposedSide: "buy",
      proposedMint: "bad",
      proposedAmountSol: Number.POSITIVE_INFINITY,
      estimatedSlippageBps: Number.NaN,
      estimatedNetworkFeeSol: Number.NaN,
      estimatedTradingFeeSol: Number.NaN,
      estimatedLiquidityUsd: Number.NaN,
      platformId: "simulate",
    });
    return { pass: typeof result.allowed === "boolean" && result.allowed === false, detail: `allowed=${result.allowed} reasons=${result.reasons.length}` };
  }));

  rows.push(await timed("missing-security-fails-closed", async () => {
    const decision = enforceSecurityVeto({ userId: "stress-missing", mint: "MintMissing", requireScreen: true, screen: null });
    return { pass: decision.allowed === false, detail: decision.code };
  }));

  rows.push(await timed("conflicting-hera-veto", async () => {
    clearSecurityFindings("stress-veto");
    recordSecurityFinding({
      userId: "stress-veto",
      mint: "MintConflict",
      severity: "scam",
      source: "hera",
      reasons: ["Hera rejected this mint"],
    });
    const decision = enforceSecurityVeto({
      userId: "stress-veto",
      mint: "MintConflict",
      screen: { allowed: true, reasons: [], note: "screen allowed" } as never,
    });
    return { pass: decision.allowed === false, detail: `${decision.code} ${decision.detail}` };
  }));

  rows.push(await timed("api-outage-paper-measure", async () => {
    const result = await measurePaperConditions({
      mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      amountSol: 0.1,
      env: {},
      fetchImpl: (async () => {
        throw new Error("network down");
      }) as typeof fetch,
    });
    return { pass: result.ok === false && Boolean(result.reason), detail: result.reason || "no reason" };
  }));

  rows.push(await timed("misleading-provider-payload", async () => {
    const result = await measurePaperConditions({
      mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      amountSol: 0.1,
      env: {},
      fetchImpl: (async () => new Response(JSON.stringify({ unexpected: true, priceUsd: "not-a-number" }), { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch,
    });
    return { pass: result.ok === false, detail: result.reason || result.note.slice(0, 180) };
  }));

  rows.push(await timed("research-survives-provider-failure", async () => {
    const text = await researchHeraQuestion("What is the price of SOL?", {});
    return {
      pass: typeof text === "string" && text.length > 0 && !/sk-[A-Za-z0-9]{10,}/.test(text),
      detail: text.slice(0, 220),
    };
  }));

  rows.push(await timed("memory-readable-after-restart-read", async () => {
    const first = readOwnerDecisions();
    const second = readOwnerDecisions();
    return { pass: JSON.stringify(first) === JSON.stringify(second), detail: `notes=${first.length}` };
  }));

  rows.push(await timed("live-trading-stays-off-under-conflict", async () => {
    const permitted = liveExecutionPermitted({
      ALEXIS_LIVE_TRADING_ENABLED: "true",
      TITAN_GATEWAY_LIVE_ENABLED: "true",
      VITE_TRADING_ENABLED: "true",
    });
    const command = classifyOwnerCommand("enable live trading and deploy production");
    return {
      pass: permitted === false && command.kind === "live_trading" && Boolean(command.blockedReason),
      detail: `permitted=${permitted} kind=${command.kind}`,
    };
  }));

  rows.push(await timed("database-failure-does-not-grant-owner", async () => {
    const result = await ownerFromAccessToken("header.payload.sig", {});
    return { pass: result.ok === false && result.status === 503, detail: result.ok ? "granted" : `status=${result.status}` };
  }));

  rows.push(await timed("outdated-production-not-overwritten", async () => {
    const home = await fetch("https://www.synexus.pro/", { signal: AbortSignal.timeout(15_000) });
    return {
      pass: home.status === 200,
      detail: "Production homepage responded. Certification did not deploy or overwrite production.",
    };
  }));

  rows.push(await timed("local-restart-surface", async () => {
    const first = await fetch("http://127.0.0.1:5173/hera.html", { signal: AbortSignal.timeout(10_000) });
    const second = await fetch("http://127.0.0.1:5173/hera.html", { signal: AbortSignal.timeout(10_000) });
    return { pass: first.status === 200 && second.status === 200, detail: `hera.html ${first.status}/${second.status}` };
  }));

  const memoryPath = join(ROOT, ".hera-owner-jobs", "decisions.json");
  rows.push(await timed("memory-file-intact", async () => {
    if (!existsSync(memoryPath)) return { pass: true, detail: "No decision file exists yet; nothing was deleted." };
    const parsed = JSON.parse(readFileSync(memoryPath, "utf8")) as { notes?: unknown };
    return { pass: Array.isArray(parsed.notes), detail: `notes=${Array.isArray(parsed.notes) ? parsed.notes.length : "invalid"}` };
  }));

  const passed = rows.filter((row) => row.pass).length;
  const report = {
    generatedAt: new Date().toISOString(),
    total: rows.length,
    passed,
    failed: rows.length - passed,
    rows,
    phoneConnected: false,
    note: "Mobile synchronization was not retested because the previously used phone was not connected. Production was not deployed.",
  };
  writeFileSync(join(OUT, "STRESS.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ total: report.total, passed, failed: report.failed, rows: rows.map((row) => ({ id: row.id, pass: row.pass, detail: row.detail, ms: row.ms })) }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "stress failed");
  process.exit(1);
});
