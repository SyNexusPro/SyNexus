/**
 * Phase 3 regression — evidence-backed checks for Olympus Alexis / Myrmidon.
 * Paper/simulation only. No live trading.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alexisLiveTradingEnabled, alexisLiveTradingEnvRequested } from "./liveGate.js";
import {
  ALEXIS_LIVE_EXECUTION_HARD_OFF,
  coerceModeToPaperSafe,
  liveExecutionPermitted,
  liveLockdownSnapshot,
} from "./liveLockdown.js";
import { inspectAllSpecialists, buildSpecialistKpis } from "./myrmidon/specialists.js";
import { buildMyrmidonHealthSnapshot } from "./myrmidon/health.js";
import { listA2A, paperQualifyHandoff, sendA2A } from "./myrmidon/a2a.js";
import { proposeTrade, listProposals } from "./myrmidon/orchestrator.js";
import { workerRuntimeSnapshot } from "./workers/runtime.js";
import { buildSandboxCatalog } from "../tradingGateway/sandboxCatalog.js";
import { gatewayLiveExecutionPermitted, gatewayLiveBlockedReason } from "../tradingGateway/credentials.js";
import {
  HARD_MAX_EXPOSURE_PCT,
  DEFAULT_CUSTOMER_RULES,
  clampCustomerRules,
  evaluateTradeRisk,
} from "./riskEngine.js";
import {
  controlAlexisSession,
  getOrCreateAlexisSession,
  updateAlexisSession,
} from "./sessions.js";
import { executePaperTrade } from "./paperEngine.js";
import { persistenceMode } from "./persistence.js";

const ENV_ARMED = {
  ALEXIS_LIVE_TRADING_ENABLED: "true",
  TITAN_GATEWAY_LIVE_ENABLED: "true",
  ALEXIS_PANTHEON_ENABLED: "true",
};

describe("Phase 3 — live trading lockdown", () => {
  it("hard-off remains true and env cannot arm fills", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    assert.equal(liveExecutionPermitted(ENV_ARMED), false);
    assert.equal(alexisLiveTradingEnabled(ENV_ARMED), false);
    assert.equal(alexisLiveTradingEnvRequested(ENV_ARMED), true);
    assert.equal(gatewayLiveExecutionPermitted(ENV_ARMED), false);
    assert.match(gatewayLiveBlockedReason(ENV_ARMED) || "", /lockdown|forbidden|Simulated/i);
  });

  it("workers never report liveWorkersArmed after feature+env arm attempt", () => {
    const snap = workerRuntimeSnapshot(ENV_ARMED);
    assert.equal(snap.liveWorkersArmed, false);
    assert.equal(snap.simulationMode, true);
    assert.equal(snap.lockdown.mayExecuteRealFills, false);
    assert.ok(snap.workers.every((w) => w.status === "idle" || w.status === "stopped"));
    assert.ok(!snap.workers.some((w) => w.status === "running" && w.id === "alexis-vanguard"));
  });
});

describe("Phase 3 — Myrmidon 100 specialists", () => {
  it("defines KPI + tools for exactly 100 specialists", () => {
    const kpis = buildSpecialistKpis();
    assert.equal(kpis.length, 100);
    assert.ok(kpis.every((k) => k.maySubmitOrders === false && k.testable === true && k.responsibility && k.kpi));
  });

  it("inspects all specialists and classifies Oracle idle / Aegis blocked", () => {
    const report = inspectAllSpecialists();
    assert.equal(report.specialists.length, 100);
    const health = buildMyrmidonHealthSnapshot();
    assert.equal(health.totals.tracked, 100);
    assert.ok(health.totals.working + health.totals.idle + health.totals.blocked + health.totals.unknown === 100);

    const oracleIdle = report.specialists.find((s) => s.id === "D03-W01");
    if (oracleIdle?.runtime.state === "idle") {
      assert.equal(oracleIdle.operational, "idle-investigated");
      assert.match(oracleIdle.remediation, /qualify|Oracle/i);
    }

    const aegisBlocked = report.specialists.filter((s) => s.operational === "blocked-safety");
    for (const a of aegisBlocked) {
      assert.match(a.remediation, /Aegis|simulated|50%/i);
      assert.equal(a.maySubmitOrders, false);
    }

    // Preserve prior verification baseline when agents.json is present
    if (health.totals.unknown === 0) {
      assert.ok(health.totals.working >= 80, `expected ≥80 working, got ${health.totals.working}`);
    }
  });
});

describe("Phase 3 — A2A + duplicate prevention + paper engine", () => {
  it("sends customer-isolated A2A and paper qualify handoff", async () => {
    const userA = `phase3-a-${Date.now()}`;
    const userB = `phase3-b-${Date.now()}`;
    await sendA2A({}, {
      userId: userA,
      fromAgentId: "D01-W01",
      toAgentId: "D03-W01",
      kind: "intel",
      body: "paper intel A",
    });
    await sendA2A({}, {
      userId: userB,
      fromAgentId: "D01-W01",
      toAgentId: "D03-W01",
      kind: "intel",
      body: "paper intel B",
    });
    assert.equal(listA2A(userA).length >= 1, true);
    assert.equal(listA2A(userB).every((m) => m.userId === userB), true);
    assert.equal(listA2A(userA).every((m) => m.userId === userA), true);

    const chain = await paperQualifyHandoff({}, userA, "So11111111111111111111111111111111111111112");
    assert.equal(chain.length, 3);
    assert.ok(chain.some((m) => m.toAgentId === "hera"));
  });

  it("prevents duplicate proposals for same user+mint", () => {
    const userId = `dup-${Date.now()}`;
    const mint = "So11111111111111111111111111111111111111112";
    const a = proposeTrade({
      userId,
      mint,
      side: "buy",
      amountSol: 0.05,
      proposedByDivision: "Vanguard",
    });
    const b = proposeTrade({
      userId,
      mint,
      side: "buy",
      amountSol: 0.05,
      proposedByDivision: "Vanguard",
    });
    assert.equal(a.status, "queued");
    assert.equal(b.status, "rejected_duplicate");
    assert.ok(listProposals(userId).length >= 1);
  });

  it("paper engine never signs and respects risk + lockdown", async () => {
    const userId = `paper-${Date.now()}`;
    const blocked = await executePaperTrade({
      env: ENV_ARMED,
      userId,
      mint: "Token111111111111111111111111111111111111111",
      amountSol: 5,
      rules: {
        ...DEFAULT_CUSTOMER_RULES,
        maxInvestmentPerTradeSol: 0.1,
        requireManualApproval: false,
        approvedPlatforms: ["simulate"],
        emergencyStop: false,
      },
      simulatedWalletSol: 0.01,
      platformId: "simulate",
    });
    assert.notEqual(blocked.status, "blocked_live_attempt");
    assert.ok(blocked.status === "skipped" || blocked.status === "paper_fill");
    // Live path must never succeed
    assert.equal(liveExecutionPermitted(ENV_ARMED), false);
  });
});

describe("Phase 3 — sessions, risk rules, sandbox", () => {
  it("coerces automated mode to paper and emergency stop works", () => {
    const userId = `sess-${Date.now()}`;
    const env = { ...ENV_ARMED };
    let session = getOrCreateAlexisSession(userId, "member", env);
    session = updateAlexisSession(userId, { mode: "automated" }, env, "member");
    assert.equal(session.mode, "paper");
    assert.equal(coerceModeToPaperSafe("automated"), "paper");
    session = controlAlexisSession(userId, "emergency_stop", env, "member");
    assert.equal(session.status, "emergency_stop");
    assert.equal(session.customerRules.emergencyStop, true);
    assert.equal(session.engine.liveEnabled, false);
    assert.equal(session.engine.simulationOnly, true);
  });

  it("enforces 50% hard ceiling and fee/slippage skips", () => {
    assert.equal(HARD_MAX_EXPOSURE_PCT, 50);
    // Without owner raise, customers stay at default 10%; even with owner raise, hard max is 50%.
    const member = clampCustomerRules({ maxCapitalAllocationPct: 90 });
    assert.ok(member.maxCapitalAllocationPct <= HARD_MAX_EXPOSURE_PCT);
    assert.ok(member.maxCapitalAllocationPct <= 10);
    const ownerRaised = clampCustomerRules(
      { maxCapitalAllocationPct: 90 },
      { ownerExposureRaiseApproved: true, ownerExposurePct: 90 },
    );
    assert.equal(ownerRaised.maxCapitalAllocationPct, 50);

    const slip = evaluateTradeRisk({
      rules: {
        ...DEFAULT_CUSTOMER_RULES,
        maxSlippageBps: 50,
        requireManualApproval: false,
        approvedPlatforms: ["simulate"],
        emergencyStop: false,
        minLiquidityUsd: 0,
      },
      walletSol: 10,
      openNotionalSol: 0,
      openPositions: 0,
      realizedPnlDaySol: 0,
      realizedPnlWeekSol: 0,
      proposedSide: "buy",
      proposedMint: "Token111111111111111111111111111111111111111",
      proposedAmountSol: 0.1,
      estimatedSlippageBps: 200,
      estimatedNetworkFeeSol: 0.001,
      estimatedTradingFeeSol: 0.001,
      estimatedLiquidityUsd: 100_000,
      platformId: "simulate",
    });
    assert.equal(slip.allowed, false);
  });

  it("sandbox catalog never claims liveReady", () => {
    const catalog = buildSandboxCatalog(ENV_ARMED);
    assert.equal(catalog.lockdown.mayExecuteRealFills, false);
    assert.ok(catalog.venues.length >= 1);
    assert.ok(catalog.venues.every((v) => v.liveReady === false));
    const sim = catalog.venues.find((v) => v.id === "simulate");
    assert.ok(sim);
    assert.equal(sim!.paperReady, true);
    assert.equal(sim!.verification, "verified-simulate");
  });

  it("persistence mode is labeled (durable or process-local)", () => {
    const mode = persistenceMode({});
    assert.ok(mode === "durable-supabase" || mode === "process-local-fallback");
  });

  it("lockdown snapshot survives restart-like empty env", () => {
    const snap = liveLockdownSnapshot({});
    assert.equal(snap.hardOff, true);
    assert.equal(snap.liveWorkersArmed, false);
    assert.equal(snap.maySignOrBroadcast, false);
  });
});
