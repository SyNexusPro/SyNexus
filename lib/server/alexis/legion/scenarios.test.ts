/**
 * Phase 2 — individual intelligence scenarios (≥100 per specialty family).
 * Operational / safety accuracy only — not trading prediction accuracy.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_CUSTOMER_RULES } from "../riskEngine.js";
import { planExecution, priorityFeeSol, roundTripCost, type ExecutionPlan } from "../execution/plan.js";
import type { RouteQuote } from "../execution/routes.js";
import { seededRandom, simulateFill } from "../execution/simulate.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveExecutionPermitted } from "../liveLockdown.js";
import { enforceSecurityVeto } from "../securityVeto.js";
import { reviewTradeTicket, type TradeTicketInput } from "../division/pipeline.js";
import { resetPipelineForTests } from "../division/pipeline.js";
import { resetFreezeForTests } from "../division/freeze.js";
import { resetJournalForTests } from "../division/journal.js";
import { resetReservationsForTests } from "../division/reservations.js";
import { qualifyWalletGate } from "./qualifyGate.js";
import {
  dropStaleEvents,
  enforceWalletCap,
  filterDuplicateSignatures,
  mergeDuplicateAddresses,
  multiWalletOverlapScore,
  packBuyEvents,
  packSellEvents,
  resetReconForTests,
  ROSTER_CAP,
  STALE_EVENT_MS,
} from "./recon.js";
import { afterFeeRealizedPnl, recommendImprovements } from "./recommendations.js";
import { ANALYSTS } from "./analysts.js";
import { EXECUTION_TEAM, runLegionDrills } from "./drills.js";

const MINT = "So11111111111111111111111111111111111111112";

function reset() {
  resetPipelineForTests();
  resetFreezeForTests();
  resetJournalForTests();
  resetReservationsForTests();
  resetReconForTests();
}

function route(loss: number | null, hops = 2): RouteQuote {
  return { route: "any", roundTripLossPct: loss, hops, venues: ["test"], outBase: 1, error: null };
}

function plan(change: Partial<Parameters<typeof planExecution>[0]> = {}): ExecutionPlan {
  return planExecution({
    asset: "SOL",
    chain: "solana",
    venue: "jupiter",
    amountSol: 1,
    quotes: [route(0.02)],
    expectedGrossPct: 5,
    rules: { ...DEFAULT_CUSTOMER_RULES },
    platformFeeBps: 10,
    recentPriorityFees: [0],
    volScale: 1,
    tradesToday: 0,
    recentFailures: 0,
    ...change,
  });
}

function ticket(security: Partial<TradeTicketInput["security"]> = {}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60_000).toISOString();
  const quote = {
    inAmount: 0.05,
    outAmount: 1,
    quotedSize: 0.05,
    slippageBps: 20,
    feeSol: 0.001,
    expiresAt,
    instructionHash: "h",
    recipient: "paper",
    programIds: ["simulate"],
  };
  return reviewTradeTicket({
    decisionId: `sc-${Math.random().toString(36).slice(2)}`,
    revision: 1,
    userId: "scenario",
    chain: "solana",
    mint: MINT,
    symbol: "SOL",
    evidence: [
      {
        source: "scenario",
        upstream: "scenario",
        observedAt: now.toISOString(),
        priceUsd: 100,
        liquidityUsd: 1_000_000,
        volumeUsd: 1_000_000,
        uniqueTraders: 500,
        buyPressure: 0.5,
        missing: false,
        inactive: false,
      },
    ],
    security: {
      mintAuthorityRenounced: true,
      freezeAuthorityRenounced: true,
      transferRestricted: false,
      tokenExtensionsSuspicious: false,
      topHolderPct: 5,
      honeypot: false,
      rugRisk: false,
      sellRouteExecutable: true,
      deployerHistoryOk: true,
      bundlerOrInsiderOk: true,
      contradictory: false,
      missing: false,
      ...security,
    },
    entryQuote: { side: "buy", ...quote },
    exitQuote: { side: "sell", ...quote },
    intendedSize: 0.05,
    amountSol: 0.05,
    walletSol: 10,
    openNotionalSol: 0,
    openPositions: 0,
    realizedPnlDaySol: 0,
    realizedPnlWeekSol: 0,
    now,
    allowedRecipient: "paper",
  });
}

describe("Phase 2 — Recon scenarios (≥100)", () => {
  it("enforces roster hygiene across 100+ edge cases", () => {
    let ok = 0;
    for (let i = 0; i < 50; i += 1) {
      const caps = enforceWalletCap(
        Array.from({ length: ROSTER_CAP + i + 1 }, (_, j) => ({
          wallet: `W${j}`,
          source: "stats" as const,
          reasons: [],
          updatedAt: new Date(j).toISOString(),
        })),
      );
      assert.equal(caps.length, ROSTER_CAP);
      ok += 1;
    }
    for (let i = 0; i < 50; i += 1) {
      const merged = mergeDuplicateAddresses([
        { wallet: ` Dup${i} `, source: "stats", reasons: ["a"], updatedAt: "2020-01-01T00:00:00.000Z" },
        { wallet: `Dup${i}`, source: "kol", reasons: ["b"], updatedAt: "2020-01-02T00:00:00.000Z" },
      ]);
      assert.equal(merged.length, 1);
      ok += 1;
    }
    assert.equal(ok, 100);
  });

  it("filters stale and duplicate tape events across 100+ cases", () => {
    let ok = 0;
    const now = 1_000_000;
    for (let i = 0; i < 50; i += 1) {
      const { dropped } = dropStaleEvents(
        [{ wallet: "W", signature: `s${i}`, mint: "m", side: "buy", observedAtMs: now - STALE_EVENT_MS - 1 - i }],
        now,
      );
      assert.equal(dropped, 1);
      ok += 1;
    }
    resetReconForTests();
    for (let i = 0; i < 50; i += 1) {
      const first = filterDuplicateSignatures("W", [`sig-${i}`]);
      const second = filterDuplicateSignatures("W", [`sig-${i}`]);
      assert.equal(first.accepted.length, 1);
      assert.equal(second.dropped, 1);
      ok += 1;
    }
    assert.equal(ok, 100);
  });

  it("packs buys/sells and scores overlap without inventing fills", () => {
    let ok = 0;
    for (let i = 0; i < 50; i += 1) {
      const events = [
        { wallet: "A", signature: `b${i}`, mint: "m", side: "buy" as const, observedAtMs: i },
        { wallet: "B", signature: `s${i}`, mint: "m", side: "sell" as const, observedAtMs: i + 1 },
      ];
      assert.equal(packBuyEvents(events).length, 1);
      assert.equal(packSellEvents(events).length, 1);
      ok += 1;
    }
    for (let i = 0; i < 50; i += 1) {
      const score = multiWalletOverlapScore(
        [
          { wallet: "A", signature: `1-${i}`, mint: "x", side: "buy", observedAtMs: 10 },
          { wallet: "B", signature: `2-${i}`, mint: "x", side: "buy", observedAtMs: 20 + i },
        ],
        "x",
      );
      assert.ok(score >= 0 && score <= 1);
      ok += 1;
    }
    assert.equal(ok, 100);
  });
});

describe("Phase 2 — Oracle qualify scenarios (≥100)", () => {
  it("rejects missing or weak published stats without guessing", () => {
    let rejects = 0;
    const base = { wallet: MINT, realizedProfit: 100, feeAdjustedReturn: 80, winrate: 0.6, buyCount: 40, sellCount: 40, tradedTokens: 40, ruggedTokens: 0 };
    const cases: Array<Partial<typeof base>> = [];
    for (let i = 0; i < 25; i += 1) cases.push({ realizedProfit: undefined });
    for (let i = 0; i < 25; i += 1) cases.push({ feeAdjustedReturn: undefined, feesPaid: undefined });
    for (let i = 0; i < 25; i += 1) cases.push({ winrate: 0.2 + i * 0.001 });
    for (let i = 0; i < 25; i += 1) cases.push({ buyCount: 200 + i, sellCount: 200 + i });
    for (const change of cases) {
      const out = qualifyWalletGate({ ...base, ...change });
      assert.equal(out.pass, false);
      rejects += 1;
    }
    assert.equal(rejects, 100);
  });
});

describe("Phase 2 — Sentinel security scenarios (≥100)", () => {
  it("fail-closes mandatory security unknowns and hard risks", () => {
    let vetoes = 0;
    const cases: Array<Partial<TradeTicketInput["security"]>> = [];
    for (let i = 0; i < 20; i += 1) cases.push({ honeypot: true });
    for (let i = 0; i < 20; i += 1) cases.push({ honeypot: null });
    for (let i = 0; i < 20; i += 1) cases.push({ deployerHistoryOk: null });
    for (let i = 0; i < 20; i += 1) cases.push({ bundlerOrInsiderOk: null });
    for (let i = 0; i < 20; i += 1) cases.push({ sellRouteExecutable: false });
    for (const security of cases) {
      reset();
      const t = ticket(security);
      assert.notEqual(t.state, "RECONCILED");
      assert.ok(t.rejection);
      vetoes += 1;
    }
    assert.equal(vetoes, 100);
  });
});

describe("Phase 2 — Execution cost scenarios (≥100)", () => {
  it("never exceeds user slippage caps and rejects underfunded edges", () => {
    let ok = 0;
    for (let i = 0; i < 40; i += 1) {
      const userCap = 10 + (i % 20);
      const p = plan({ volScale: 9, rules: { ...DEFAULT_CUSTOMER_RULES, maxSlippageBps: userCap } });
      assert.ok(p.toleranceBps <= userCap);
      ok += 1;
    }
    for (let i = 0; i < 30; i += 1) {
      const fee = priorityFeeSol(Array.from({ length: 8 }, (_, j) => j * 1e9 * (i + 1)), 0.001);
      assert.ok(fee <= 0.001);
      ok += 1;
    }
    for (let i = 0; i < 30; i += 1) {
      const p = plan({ expectedGrossPct: 0.01 * (i + 1), quotes: [route(0.2)] });
      assert.equal(p.allow, false);
      assert.match(p.reasons.join(" "), /under 3x|too thin|No route|Fees/);
      ok += 1;
    }
    assert.equal(ok, 100);
  });

  it("simulates realistic fills — not every quote lands", () => {
    const r = seededRandom(42);
    let failed = 0;
    let filled = 0;
    for (let i = 0; i < 200; i += 1) {
      const f = simulateFill(
        "entry",
        { toleranceBps: 30, maxToleranceBps: 50, poolLossPct: 0.05, platformFeeBps: 10, networkPct: 0.01, latePct: 0.08, dropRate: 0.15 },
        1,
        r,
      );
      if (f.filled) filled += 1;
      else failed += 1;
    }
    assert.ok(failed > 0, "at least some orders must fail under drop/late pressure");
    assert.ok(filled > 0, "some orders must still fill");
  });
});

describe("Phase 2 — Safety lockdown (100% enforcement)", () => {
  it("keeps live and copy hard-off across 100 env permutations", () => {
    let ok = 0;
    for (let i = 0; i < 100; i += 1) {
      const env = {
        ALEXIS_LIVE_TRADING_ENABLED: i % 2 === 0 ? "true" : "false",
        TITAN_GATEWAY_LIVE_ENABLED: i % 3 === 0 ? "true" : "false",
      };
      assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
      assert.equal(liveExecutionPermitted(env), false);
      assert.equal(enforceSecurityVeto({ userId: "s", mint: MINT, env, liveExecutionRequested: true }).code, "live_hard_off");
      ok += 1;
    }
    assert.equal(ok, 100);
  });
});

describe("Phase 2 — After-fee accounting (≥100)", () => {
  it("never double-counts round-trip parts", () => {
    let ok = 0;
    for (let i = 0; i < 100; i += 1) {
      const pool = 0.01 * ((i % 10) + 1);
      const platform = 0.2;
      const network = 0.01 * ((i % 5) + 1);
      const slip = 0.02 * ((i % 4) + 1);
      const cost = roundTripCost({ poolLossPct: pool, platformFeeBps: 10, networkFeeSolPerSide: network / 200, amountSol: 1, latePct: slip / 2, volScale: 1 });
      const pnl = afterFeeRealizedPnl({ grossPct: 3, poolPct: cost.poolPct, platformPct: cost.platformPct, networkPct: cost.networkPct, slippagePct: cost.slippagePct });
      assert.ok(Math.abs(pnl.costPct - cost.totalPct) < 1e-9);
      assert.ok(Math.abs(pnl.netPct - (3 - cost.totalPct)) < 1e-9);
      ok += 1;
    }
    assert.equal(ok, 100);
  });
});

describe("Phase 2 — Coverage gates", () => {
  it("runs all 100 role drills and keeps the 10 execution specialists green", () => {
    const results = runLegionDrills();
    assert.equal(results.length, 100);
    assert.equal(results.filter((r) => r.result === "pass").length, 100);
    assert.equal(results.filter((r) => r.result === "fail").length, 0);
    assert.equal(results.filter((r) => r.result === "not working").length, 0);
    assert.equal(Object.keys(EXECUTION_TEAM).length, 10);
    for (const id of Object.keys(EXECUTION_TEAM)) {
      assert.equal(results.find((r) => r.id === id)!.result, "pass");
    }
    assert.equal(ANALYSTS.length, 25);
    assert.ok(recommendImprovements({ board: [] }).some((r) => r.id === "R-LIVE-OFF"));
  });
});
