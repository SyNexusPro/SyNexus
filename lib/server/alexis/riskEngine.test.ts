import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HARD_MAX_EXPOSURE_PCT,
  OWNER_DEFAULT_EXPOSURE_PCT,
  clampCustomerRules,
  evaluateTradeRisk,
  DEFAULT_CUSTOMER_RULES,
} from "./riskEngine.js";
import { myrmidonCounts, buildMyrmidonRoster } from "./myrmidon/inventory.js";
import { proposeTrade } from "./myrmidon/orchestrator.js";

test("hard capital ceiling stays at 50%", () => {
  assert.equal(HARD_MAX_EXPOSURE_PCT, 50);
  const raised = clampCustomerRules({ maxCapitalAllocationPct: 80 }, { ownerExposureRaiseApproved: true, ownerExposurePct: 80 });
  assert.equal(raised.maxCapitalAllocationPct, 50);
  const noRaise = clampCustomerRules({ maxCapitalAllocationPct: 40 });
  assert.equal(noRaise.maxCapitalAllocationPct, OWNER_DEFAULT_EXPOSURE_PCT);
});

test("risk engine skips when fees exceed customer limit", () => {
  const result = evaluateTradeRisk({
    rules: { ...DEFAULT_CUSTOMER_RULES, maxTotalTradingFeesSol: 0.01, approvedPlatforms: ["simulate"] },
    walletSol: 10,
    openNotionalSol: 0,
    openPositions: 0,
    realizedPnlDaySol: 0,
    realizedPnlWeekSol: 0,
    proposedSide: "buy",
    proposedMint: "So11111111111111111111111111111111111111112",
    proposedAmountSol: 0.1,
    estimatedSlippageBps: 10,
    estimatedNetworkFeeSol: 0.001,
    estimatedTradingFeeSol: 0.5,
    estimatedLiquidityUsd: 100_000,
    platformId: "simulate",
  });
  assert.equal(result.allowed, false);
  assert.match(result.skippedTradeExplanation || "", /fees exceed/i);
});

test("Myrmidon Legion maps 100 existing corps specialists", () => {
  const counts = myrmidonCounts();
  assert.equal(counts.agents, 100);
  assert.equal(buildMyrmidonRoster().length, 100);
  assert.equal(counts.legion, "The Myrmidon Legion");
});

test("orchestrator rejects duplicate proposals for the same customer", () => {
  const a = proposeTrade({
    userId: "user-a",
    mint: "Mint111111111111111111111111111111111111111",
    side: "buy",
    amountSol: 0.1,
    proposedByDivision: "Oracle",
  });
  const b = proposeTrade({
    userId: "user-a",
    mint: "Mint111111111111111111111111111111111111111",
    side: "buy",
    amountSol: 0.1,
    proposedByDivision: "Vanguard",
  });
  assert.equal(a.status, "queued");
  assert.equal(b.status, "rejected_duplicate");
});
