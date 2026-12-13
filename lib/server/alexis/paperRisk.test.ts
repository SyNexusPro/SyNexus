import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluatePaperRisk, PAPER_RISK_RULES } from "./paperRisk.ts";
import { liveExecutionPermitted } from "./liveLockdown.ts";

describe("Alexis paper risk controls", () => {
  it("keeps live execution disabled", () => {
    assert.equal(liveExecutionPermitted(), false);
  });

  it("does not enter a falling series and keeps exposure capped", () => {
    const falling = Array.from({ length: 80 }, (_, i) => 100 - i);
    const result = evaluatePaperRisk(falling);
    assert.equal(result.trades, 0);
    assert.ok(result.rejectedEntries > 0);
    assert.equal(PAPER_RISK_RULES.exposurePct, 10);
  });

  it("exits a losing paper position at the stop instead of holding the full decline", () => {
    const prices = Array.from({ length: 40 }, (_, i) => 100 + i);
    prices.push(140, 120, 100, 90);
    const result = evaluatePaperRisk(prices);
    assert.ok(result.trades >= 1);
    assert.ok(result.maxDrawdownPct < 20);
  });

  it("uses only earlier prices, so a later crash cannot change an earlier decision record", () => {
    const base = Array.from({ length: 50 }, (_, i) => 80 + i * 0.4);
    const first = evaluatePaperRisk(base);
    const extended = evaluatePaperRisk([...base, 10, 9, 8]);
    assert.ok(extended.trades >= first.trades);
  });
});
