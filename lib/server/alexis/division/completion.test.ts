import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { publishAgentMessage, readAgentMessages, resetAgentBusForTests } from "./agentBus.js";
import { coordinateSharedOpportunity } from "./coordinator.js";
import { resetFreezeForTests } from "./freeze.js";
import { resetJournalForTests } from "./journal.js";
import { reconcileSimulatedSubmission, resetOrderOperatorForTests, simulateApprovedOrder } from "./orderOperator.js";
import { openPaperPosition, protectPaperPosition, resetPaperPositionsForTests } from "./paperPositions.js";
import { classifyRegime, measureForwardPaper, measureRegimes } from "./paperPerformance.js";
import { resetPipelineForTests } from "./pipeline.js";
import { resetReservationsForTests } from "./reservations.js";
import { publishSharedSnapshot, resetSharedIntelForTests } from "./sharedIntel.js";
import { resetSpotterForTests, scanMint, spotterMonitorStatus, startSpotterMonitor, stopSpotterMonitor } from "./spotterMonitor.js";
import { callApprovedTool, defaultRunners } from "../../hera/approvedTools.js";
import { heraAlexisOversightText } from "./oversight.js";
import { planHeraResearch } from "../../hera/intelligenceRouter.js";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function resetAll() {
  resetJournalForTests();
  resetFreezeForTests();
  resetReservationsForTests();
  resetPipelineForTests();
  resetSharedIntelForTests();
  resetAgentBusForTests();
  resetPaperPositionsForTests();
  resetOrderOperatorForTests();
  resetSpotterForTests();
}

test("agent bus rejects detection published by a role without detect permission", () => {
  resetAll();
  const denied = publishAgentMessage({
    from: "operator",
    to: "researcher",
    topic: "detection",
    mint: MINT,
    body: "operator cannot detect",
  });
  assert.equal(denied.ok, false);
  const allowed = publishAgentMessage({
    from: "spotter",
    to: "researcher",
    topic: "detection",
    mint: MINT,
    body: "shared detection",
  });
  assert.equal(allowed.ok, true);
  assert.equal(readAgentMessages("researcher").length, 1);
});

test("shared snapshot can be reviewed by the five-agent coordinator", () => {
  resetAll();
  const now = new Date();
  publishSharedSnapshot({
    chain: "solana",
    mint: MINT,
    symbol: "BONK",
    observedAt: now.toISOString(),
    sources: [
      {
        source: "dexscreener",
        upstream: "dexscreener",
        status: "live",
        priceUsd: 0.00002,
        liquidityUsd: 80_000,
        volumeUsd: 40_000,
        buys: 20,
        sells: 18,
        observedAt: now.toISOString(),
        detail: "fixture",
      },
      {
        source: "raydium",
        upstream: "raydium",
        status: "live",
        priceUsd: 0.0000203,
        liquidityUsd: 79_000,
        volumeUsd: 39_000,
        buys: null,
        sells: null,
        observedAt: now.toISOString(),
        detail: "fixture",
      },
    ],
    signals: ["fixture"],
    missingMarketData: false,
    inactiveMarket: false,
  });
  const result = coordinateSharedOpportunity({
    chain: "solana",
    mint: MINT,
    decisionId: "coord_ok",
    amountSol: 0.05,
    walletSol: 2,
    now,
    security: {
      mintAuthorityRenounced: true,
      freezeAuthorityRenounced: true,
      transferRestricted: false,
      tokenExtensionsSuspicious: false,
      topHolderPct: 10.62,
      honeypot: false,
      rugRisk: false,
      sellRouteExecutable: true,
      deployerHistoryOk: true,
      bundlerOrInsiderOk: true,
      contradictory: false,
      missing: false,
    },
  });
  assert.equal(result.ok, true);
  assert.equal(result.ticket?.state, "RECONCILED");
  assert.equal(result.messages > 0, true);
});

test("order operator simulates an approved ticket and refuses duplicates and missing approval", () => {
  resetAll();
  const base = {
    decisionId: "op1",
    revision: 1,
    mint: MINT,
    amountSol: 0.05,
    recipient: "paper-recipient",
    allowedRecipient: "paper-recipient",
    programIds: ["simulate"],
    allowedPrograms: ["simulate"],
    instructionHash: "hash",
    approvedInstructionHash: "hash",
    maxAuthorizedDebit: 0.06,
    minimumAcceptableOutput: 1,
    quotedOutput: 10,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    approved: true,
  };
  const first = simulateApprovedOrder(base);
  assert.equal(first.ok, true);
  assert.equal(first.status, "reconciled");
  assert.equal(first.successClaimed, false);
  assert.equal(first.liveSubmitted, false);
  assert.equal(simulateApprovedOrder(base).ok, false);
  assert.equal(simulateApprovedOrder({ ...base, decisionId: "op2", approved: false }).ok, false);
  assert.equal(simulateApprovedOrder({ ...base, decisionId: "op3", recipient: "other" }).ok, false);
  assert.equal(reconcileSimulatedSubmission("missing").successClaimed, false);
  assert.equal(reconcileSimulatedSubmission(first.submissionId || "").ok, true);
});

test("paper position protection simulates stop-loss, liquidity, and scam exits", () => {
  resetAll();
  const opened = openPaperPosition({
    id: "pos-stop",
    decisionId: "pos-stop",
    mint: MINT,
    chain: "solana",
    amountSol: 0.05,
    entryPriceUsd: 1,
    liquidityUsd: 50_000,
    stopLossPct: 12,
    exposurePct: 10,
  });
  assert.equal(opened.ok, true);
  const stopped = protectPaperPosition("pos-stop", {
    priceUsd: 0.8,
    liquidityUsd: 50_000,
    previousLiquidityUsd: 50_000,
    permissionsChanged: false,
    suspiciousWhale: false,
    securityWarning: false,
    scamDetected: false,
    walletSol: 2,
    openExposureSol: 0.05,
  });
  assert.equal(stopped.exitSimulated, true);
  assert.equal(stopped.guaranteedSale, false);

  openPaperPosition({
    id: "pos-liq",
    decisionId: "pos-liq",
    mint: MINT,
    chain: "solana",
    amountSol: 0.05,
    entryPriceUsd: 1,
    liquidityUsd: 50_000,
    stopLossPct: 12,
    exposurePct: 10,
  });
  const liquidity = protectPaperPosition("pos-liq", {
    priceUsd: 1,
    liquidityUsd: 10_000,
    previousLiquidityUsd: 50_000,
    permissionsChanged: false,
    suspiciousWhale: false,
    securityWarning: false,
    scamDetected: false,
    walletSol: 2,
    openExposureSol: 0.05,
  });
  assert.equal(liquidity.exitSimulated, true);

  openPaperPosition({
    id: "pos-scam",
    decisionId: "pos-scam",
    mint: MINT,
    chain: "solana",
    amountSol: 0.05,
    entryPriceUsd: 1,
    liquidityUsd: 50_000,
    stopLossPct: 12,
    exposurePct: 10,
  });
  const scam = protectPaperPosition("pos-scam", {
    priceUsd: 1,
    liquidityUsd: 50_000,
    previousLiquidityUsd: 50_000,
    permissionsChanged: true,
    suspiciousWhale: true,
    securityWarning: true,
    scamDetected: true,
    walletSol: 2,
    openExposureSol: 0.05,
  });
  assert.equal(scam.exitSimulated, true);
  assert.equal(scam.reasons?.some((reason) => /Scam or security warning/.test(reason)), true);

  const over = openPaperPosition({
    id: "pos-over",
    decisionId: "pos-over",
    mint: MINT,
    chain: "solana",
    amountSol: 1,
    entryPriceUsd: 1,
    liquidityUsd: 50_000,
    stopLossPct: 12,
    exposurePct: 80,
  });
  assert.equal(over.ok, false);
});

test("regime classifier separates bullish, bearish, sideways, and volatile windows", () => {
  const bullish = Array.from({ length: 60 }, (_, i) => 100 + i);
  const bearish = Array.from({ length: 60 }, (_, i) => 160 - i);
  const sideways = Array.from({ length: 60 }, (_, i) => 100 + (i % 2) * 0.2);
  const volatile = Array.from({ length: 60 }, (_, i) => 100 + (i % 2 === 0 ? 12 : -11));
  assert.equal(classifyRegime(bullish), "bullish");
  assert.equal(classifyRegime(bearish), "bearish");
  assert.equal(classifyRegime(sideways), "sideways");
  assert.equal(classifyRegime(volatile), "volatile");
  const grouped = measureRegimes([...bullish, ...bearish, ...sideways, ...volatile], 60);
  assert.equal(grouped.bullish.length, 1);
  assert.equal(grouped.bearish.length, 1);
  assert.equal(grouped.sideways.length, 1);
  assert.equal(grouped.volatile.length, 1);
  const forward = measureForwardPaper([...bullish, ...sideways, ...bearish]);
  assert.equal(forward.forwardSamples > 0, true);
  assert.equal(forward.historicalSamples > 0, true);
});

test("journal migration stays additive and append-only", () => {
  const sql = readFileSync("supabase/migrations/20261211_alexis_intelligence_journal.sql", "utf8");
  assert.match(sql, /create table if not exists public\.alexis_intelligence_journal/);
  assert.match(sql, /enable row level security/);
  assert.match(sql, /revoke update, delete/);
  assert.doesNotMatch(sql, /drop table/i);
  assert.match(sql, /not applied/i);
});

test("Hera research plan includes Alexis questions and oversight text uses recorded state", async () => {
  resetAll();
  const plan = planHeraResearch("What is Alexis monitoring and what is the operational status?");
  assert.equal(plan.gateway || plan.alexus, true);
  const text = heraAlexisOversightText({});
  assert.match(text, /Alexis oversight from recorded system data/);
  assert.match(text, /Live execution hard-off/);
  const runners = defaultRunners({});
  // Oversight is owner-only. A caller without verified owner context must be refused.
  assert.deepEqual(await callApprovedTool("alexis_oversight", {}, runners), { ok: false, error: "owner_only_tool" });
  assert.deepEqual(await callApprovedTool("alexis_oversight", {}, runners, { owner: false, userId: "member" }), {
    ok: false,
    error: "owner_only_tool",
  });
  const report = await callApprovedTool("alexis_oversight", {}, runners, { owner: true, userId: "owner" });
  assert.equal(report.ok, true);
  if (report.ok) assert.match(report.text, /Alexis oversight from recorded system data/);
});

test("spotter scan records shared intelligence from injected provider responses", async () => {
  resetAll();
  const fetchImpl = (async (url: string | URL) => {
    const href = String(url);
    if (href.includes("dexscreener")) {
      return new Response(JSON.stringify({
        pairs: [{
          chainId: "solana",
          dexId: "raydium",
          pairAddress: "pair",
          priceUsd: "0.00002",
          liquidity: { usd: 80000 },
          volume: { h24: 40000 },
          txns: { h24: { buys: 80, sells: 20 } },
          baseToken: { address: MINT, symbol: "BONK", name: "Bonk" },
        }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({}), { status: 503 });
  }) as typeof fetch;
  const snapshot = await scanMint({
    chain: "solana",
    mint: MINT,
    symbol: "BONK",
    env: {},
    fetchImpl,
    minIntervalMs: 0,
  });
  assert.equal(snapshot.mint, MINT);
  assert.equal(snapshot.sources.some((row) => row.source === "dexscreener"), true);
  assert.equal(spotterMonitorStatus().simulationOnly, true);
  const started = startSpotterMonitor({});
  assert.equal(started.running, true);
  stopSpotterMonitor();
  assert.equal(spotterMonitorStatus().running, false);
});
