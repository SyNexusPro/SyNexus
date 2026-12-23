import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DYNAMIC_NET_TRAIL, dynamicStopFloorNetPct, netTrailFloor, netTrailReason } from "../division/netProfitTrail.js";
import { openPaperPosition, protectPaperPosition, resetPaperPositionsForTests } from "../division/paperPositions.js";
import { computeCausalAssetWeights, computeVolTargetedSizePct } from "./portfolioWeights.js";
import { ADJUSTED_PAPER_RISK_STACK, roundTripCostPct } from "./riskGuard.js";
import { HARD_MAX_EXPOSURE_PCT } from "../riskEngine.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";

describe("Alexis 5-point paper risk adjustments", () => {
  it("keeps live execution hard-off and Aegis 50% hard cap intact", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    assert.equal(HARD_MAX_EXPOSURE_PCT, 50);
    assert.ok(ADJUSTED_PAPER_RISK_STACK.exposurePct <= HARD_MAX_EXPOSURE_PCT);
  });

  it("ratchets dynamic stop from initial loss floor up to breakeven (+0.2% net) once +2.5% net is reached", () => {
    assert.equal(
      dynamicStopFloorNetPct({ initialStopPct: 5, peakNetPct: 2.0, breakevenArmPct: 2.5, breakevenFloorPct: 0.2 }),
      -5,
    );
    assert.equal(
      dynamicStopFloorNetPct({ initialStopPct: 5, peakNetPct: 2.6, breakevenArmPct: 2.5, breakevenFloorPct: 0.2 }),
      0.2,
    );
  });

  it("arms earlier net-profit trail at +4% net and retains 65% of peak open profit without capping upside", () => {
    assert.equal(netTrailFloor(3.9, DYNAMIC_NET_TRAIL), null);
    assert.equal(Number((netTrailFloor(4.0, DYNAMIC_NET_TRAIL) ?? 0).toFixed(4)), 2.6);
    assert.equal(Number((netTrailFloor(20.0, DYNAMIC_NET_TRAIL) ?? 0).toFixed(4)), 13.0);
    assert.ok(netTrailReason(6.0, 3.8, DYNAMIC_NET_TRAIL)?.includes("65% retained"));
    assert.equal(netTrailReason(6.0, 4.5, DYNAMIC_NET_TRAIL), null);
  });

  it("protects live paper positions using dynamic breakeven stop and custom 4%/65% net trail", () => {
    resetPaperPositionsForTests();
    const opened = openPaperPosition({
      id: "dyn-1",
      decisionId: "dyn-1",
      chain: "solana",
      mint: "So11111111111111111111111111111111111111112",
      amountSol: 1,
      exposurePct: 10,
      entryPriceUsd: 100,
      liquidityUsd: 100_000,
      stopLossPct: DYNAMIC_NET_TRAIL.stopPct,
      netTrailCostPct: roundTripCostPct(),
      netTrailArmPct: DYNAMIC_NET_TRAIL.armPct,
      netTrailRetain: DYNAMIC_NET_TRAIL.retain,
      breakevenArmPct: DYNAMIC_NET_TRAIL.breakevenArmPct,
      breakevenFloorPct: DYNAMIC_NET_TRAIL.breakevenFloorPct,
    });
    assert.ok(opened.ok);
    const mark = (priceUsd: number) =>
      protectPaperPosition("dyn-1", {
        priceUsd,
        liquidityUsd: 100_000,
        previousLiquidityUsd: 100_000,
        walletSol: 10,
        openExposureSol: 1,
        permissionsChanged: false,
        suspiciousWhale: false,
        securityWarning: false,
        scamDetected: false,
      });
    // Reach +3.0% net (+3.7% gross) -> arms breakeven (+0.2% net = +0.9% gross) without exiting
    assert.equal(mark(103.7).exitSimulated, false);
    // Pullback to +0.1% net (100.8) -> dynamic breakeven stop fires instead of waiting for -5% stop!
    const beExit = mark(100.8);
    assert.equal(beExit.exitSimulated, true);
    assert.ok(beExit.reasons?.some((r) => /Dynamic breakeven stop/i.test(r)));
  });

  it("drops negative-expectancy assets into cash reserve and caps single-asset & total Aegis exposure", () => {
    const { weights, reserveFraction } = computeCausalAssetWeights([
      { asset: "BONK", trades: 10, netUsd: 12.5, profitFactor: 1.65 },
      { asset: "BTC", trades: 5, netUsd: 0.4, profitFactor: 1.1 },
      { asset: "AVAX", trades: 15, netUsd: -5.05, profitFactor: 0.28 },
      { asset: "LINK", trades: 13, netUsd: -5.11, profitFactor: 0.13 },
      { asset: "SOL", trades: 12, netUsd: -4.05, profitFactor: 0.13 },
    ]);
    assert.equal(weights.AVAX, 0);
    assert.equal(weights.LINK, 0);
    assert.equal(weights.SOL, 0);
    assert.ok((weights.BONK ?? 0) > 0 && (weights.BONK ?? 0) <= 0.25);
    assert.ok((weights.BTC ?? 0) > 0 && (weights.BTC ?? 0) <= 0.25);
    const totalAlloc = Object.values(weights).reduce((s, v) => s + v, 0);
    assert.ok(totalAlloc <= 0.5001, `Total weight ${totalAlloc} must respect 50% Aegis ceiling`);
    assert.ok(reserveFraction >= 0.4999, `Cash reserve ${reserveFraction} must remain >= 50%`);
  });

  it("scales position size inversely with stop width and volatility without ever exceeding 50% Aegis cap", () => {
    const tightVol = computeVolTargetedSizePct({
      baseMaxExposurePct: 30,
      stopLossPct: 4,
      riskPerTradePct: 0.8,
      atrPct: 0.012,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    });
    const highVol = computeVolTargetedSizePct({
      baseMaxExposurePct: 30,
      stopLossPct: 6,
      riskPerTradePct: 0.8,
      atrPct: 0.032,
      targetVolAtrPct: 0.016,
      minExposurePct: 5,
    });
    const capped = computeVolTargetedSizePct({
      baseMaxExposurePct: 90,
      stopLossPct: 1,
      riskPerTradePct: 5,
      atrPct: 0.005,
      targetVolAtrPct: 0.02,
    });
    assert.ok(tightVol > highVol, `tightVol (${tightVol}) should size larger than highVol (${highVol})`);
    assert.equal(capped, HARD_MAX_EXPOSURE_PCT);
  });
});
