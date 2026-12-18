import test from "node:test";
import assert from "node:assert/strict";
import { openPaperPosition, protectPaperPosition, resetPaperPositionsForTests, type PaperMark } from "./paperPositions.js";
import { NET_PROFIT_TRAIL, netTrailFloor } from "./netProfitTrail.js";
import { roundTripCostPct } from "../performance/riskGuard.js";

function start(enabled = true) {
  resetPaperPositionsForTests();
  const result = openPaperPosition({
    id: "net-trail", decisionId: "net-trail", chain: "solana", mint: "test",
    amountSol: 1, exposurePct: 10, entryPriceUsd: 100, liquidityUsd: 50000,
    stopLossPct: NET_PROFIT_TRAIL.stopPct, netTrailCostPct: enabled ? roundTripCostPct() : undefined,
  });
  assert.ok(result.ok);
}

function mark(priceUsd: number | null, extra: Partial<PaperMark> = {}) {
  return protectPaperPosition("net-trail", {
    priceUsd, liquidityUsd: 50000, previousLiquidityUsd: 50000, walletSol: 10, openExposureSol: 1,
    permissionsChanged: false, suspiciousWhale: false, securityWarning: false, scamDetected: false, ...extra,
  });
}

test("5% is net, not gross; the inactive trial does not change the control", () => {
  start();
  assert.equal(mark(105.69).exitSimulated, false);
  assert.equal(mark(102).exitSimulated, false);
  start(false);
  assert.equal(mark(105.70).exitSimulated, false);
  assert.equal(mark(103.70).exitSimulated, false);
});

test("continuous floor follows net gains without selling at the peak", () => {
  for (const [peak, floor] of [[5, 3], [7.5, 4.5], [10, 6], [25, 15], [50, 30]]) {
    start();
    assert.equal(netTrailFloor(peak), floor);
    assert.equal(mark(100.7 + peak).exitSimulated, false);
    const exit = mark(100.7 + floor);
    assert.equal(exit.exitSimulated, true);
    assert.ok(exit.reasons?.some(r => r.includes(`floor ${floor.toFixed(4)}%`)));
    assert.equal(mark(100).exitSimulated, false);
  }
});

test("floor never retreats; a gap uses the observed price, including a loss", () => {
  start();
  for (const p of [105.7, 110.7, 107, 108]) assert.equal(mark(p).exitSimulated, false);
  const gap = mark(99);
  assert.ok(gap.reasons?.some(r => r.includes("floor 6.0000%") && r.includes("observed -1.7000%")));
  assert.equal(gap.guaranteedSale, false);
});

test("bad highs cannot arm the trail; the stop and emergency protections remain independent", () => {
  start();
  for (const p of [null, Infinity, 999, 101]) assert.equal(mark(p).exitSimulated, false);
  assert.ok(mark(92).reasons?.some(r => r.includes("Stop-loss of 8%")));
  start();
  assert.equal(mark(null, { securityWarning: true }).exitSimulated, true);
  start();
  assert.equal(mark(102, { liquidityUsd: 5000 }).exitSimulated, true);
  start();
  assert.equal(mark(102, { openExposureSol: 5.1 }).exitSimulated, true);
  start();
  assert.equal(mark(150.7).exitSimulated, false);
  assert.ok(mark(135).reasons?.some(r => r.includes("peak giveback")));
});
