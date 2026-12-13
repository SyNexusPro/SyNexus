import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  HARD_MAX_EXPOSURE_PCT,
  evaluateTradeRisk,
  DEFAULT_CUSTOMER_RULES,
  clampCustomerRules,
} from "./riskEngine.js";

/**
 * Simulated-balance tests for Aegis capital blocks — no real funds, no live trading.
 */
describe("Aegis capital simulation (no real funds)", () => {
  it("blocks oversized buys when simulated wallet leaves near-zero investable ceiling", () => {
    const result = evaluateTradeRisk({
      rules: {
        ...DEFAULT_CUSTOMER_RULES,
        maxCapitalAllocationSol: 10,
        maxCapitalAllocationPct: 50,
        maxInvestmentPerTradeSol: 1,
        requireManualApproval: false,
        emergencyStop: false,
        approvedPlatforms: ["simulate"],
        approvedMints: [],
        minLiquidityUsd: 0,
      },
      walletSol: 0.006,
      openNotionalSol: 0,
      openPositions: 0,
      realizedPnlDaySol: 0,
      realizedPnlWeekSol: 0,
      proposedSide: "buy",
      proposedMint: "Token111111111111111111111111111111111111111",
      proposedAmountSol: 0.1,
      estimatedSlippageBps: 10,
      estimatedNetworkFeeSol: 0.0001,
      estimatedTradingFeeSol: 0.0001,
      estimatedLiquidityUsd: 100_000,
      platformId: "simulate",
      ownerExposureRaiseApproved: true,
      ownerExposurePct: 50,
    });
    assert.equal(result.allowed, false);
    assert.match(result.reasons.join(" "), /ceiling|capital|allocation/i);
  });

  it("never allows customer exposure policy above the 50% hard ceiling", () => {
    const raised = clampCustomerRules(
      { maxCapitalAllocationPct: 100 },
      { ownerExposureRaiseApproved: true, ownerExposurePct: 100 },
    );
    assert.equal(HARD_MAX_EXPOSURE_PCT, 50);
    assert.equal(raised.maxCapitalAllocationPct, 50);
  });

  it("allows a small paper trade when simulated wallet is funded", () => {
    const result = evaluateTradeRisk({
      rules: {
        ...DEFAULT_CUSTOMER_RULES,
        maxCapitalAllocationSol: 5,
        maxCapitalAllocationPct: 50,
        maxInvestmentPerTradeSol: 1,
        requireManualApproval: false,
        emergencyStop: false,
        approvedPlatforms: ["simulate"],
        approvedMints: [],
        minLiquidityUsd: 0,
      },
      walletSol: 2,
      openNotionalSol: 0,
      openPositions: 0,
      realizedPnlDaySol: 0,
      realizedPnlWeekSol: 0,
      proposedSide: "buy",
      proposedMint: "Token111111111111111111111111111111111111111",
      proposedAmountSol: 0.2,
      estimatedSlippageBps: 10,
      estimatedNetworkFeeSol: 0.0001,
      estimatedTradingFeeSol: 0.0001,
      estimatedLiquidityUsd: 100_000,
      platformId: "simulate",
      ownerExposureRaiseApproved: true,
      ownerExposurePct: 50,
    });
    assert.equal(result.allowed, true);
  });
});
