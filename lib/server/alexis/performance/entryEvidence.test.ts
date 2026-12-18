import assert from "node:assert/strict";
import test from "node:test";
import { evaluateImprovedPaper } from "./engine.js";
import { entryEvidence, ENTRY_HISTORY_HOURS } from "./entryEvidence.js";
import { entryDecision, VALIDATED_RISK_STACK as base } from "./riskGuard.js";
import type { Candle } from "./strategies.js";

const n = ENTRY_HISTORY_HOURS;
const now = n * 3600;
function history(price = (i: number) => 100 * 1.002 ** i): Candle[] {
  return Array.from({ length: n }, (_, i) => {
    const c = price(i);
    return { t: i * 3600, o: c, c, h: c * 1.01, l: c * 0.99, v: 100 };
  });
}

test("only prior non-overlapping observations count, with two fees and two slipped fills", () => {
  const bars = history();
  const result = entryEvidence(bars, base, now);
  assert.equal(result.allow, true);
  assert.equal(result.observations, 37);
  assert.equal(result.positive, 37);
  const expected = (1.002 ** 12 * 0.9975 ** 2 * 0.999 / 1.001 - 1) * 100;
  assert.ok(Math.abs(result.meanNetPct! - expected) < 1e-9);
  assert.equal(entryEvidence(bars, { ...base, feeRate: 0.02 }, now).reason, "no_net_edge");
  assert.equal(entryEvidence(bars, { ...base, slippageRate: -0.01 }, now).reason, "invalid_strategy");
});

test("large swings without signed follow-through fail after costs", () => {
  const bars = history(i => 100 + 5 * Math.cos((i - 11) * Math.PI / 6));
  const result = entryEvidence(bars, base, now);
  assert.equal(result.reason, "no_net_edge");
  assert.equal(result.positive, 0);
  assert.ok(result.observations >= 8 && result.meanNetPct! < 0);
  const sparse = history(i => i === n - 1 ? 105 : 100);
  assert.equal(entryEvidence(sparse, base, now).reason, "insufficient_observations");
});

test("stale, forming, missing, impossible and unpriced observations cannot qualify", () => {
  const bars = history();
  for (const at of [now - 1, now + 3600]) {
    assert.equal(entryEvidence(bars, base, at).reason, "stale_or_forming_hour");
  }
  assert.equal(entryEvidence(bars.slice(1), base, now).reason, "history_short");
  const change = (i: number, patch: Partial<Candle>) =>
    entryEvidence(bars.map((b, j) => i === j ? { ...b, ...patch } : b), base, now).reason;
  assert.equal(change(10, { t: 0 }), "hourly_gap");
  assert.equal(change(10, { h: 1 }), "invalid_bar");
  assert.equal(change(10, { v: null }), "invalid_bar");
  assert.equal(change(25, { v: 0 }), "unpriced_observation");
  assert.equal(change(n - 1, { v: 0 }), "momentum_or_volume_faded");
});

test("the optional desk veto never overrides a rejected base signal", () => {
  const bars = history();
  assert.equal(entryDecision(bars).allow, true);
  assert.equal(entryDecision(bars).evidence, undefined);
  assert.equal(entryDecision(bars, base, now).evidence?.allow, true);
  assert.equal(entryDecision(bars, base, now + 3600).allow, false);
  const blocked = entryDecision(bars, { ...base, minEdgeMultiple: 100 }, now);
  assert.equal(blocked.allow, false);
  assert.equal(blocked.evidence, undefined);
});

function replay(future: [number, number, number, number?][], arm: "guard" | "measured" = "measured") {
  const bars = history().concat(future.map(([o, c, l, v = 100], i) =>
    ({ t: now + i * 3600, o, c, h: Math.max(o, c), l, v })));
  return evaluateImprovedPaper(bars, { ...base, stopLossPct: 8 }, {
    deskReplay: arm, tradeFrom: n - 1, useConsensus: false, learnOnline: false,
  });
}

test("both arms enter next open, honor entry-hour stops and charge both fees", () => {
  for (const arm of ["guard", "measured"] as const) {
    const { trades } = replay([[200, 210, 180]], arm);
    assert.equal(trades.length, 1);
    const t = trades[0]!;
    assert.equal(t.entryIndex, n);
    assert.equal(t.entryPrice, 200 * 1.001);
    assert.equal(t.exitIndex, n);
    assert.equal(t.exitReason, "stop");
    assert.equal(t.exitPrice, 184 * 0.999);
    assert.ok(t.netBookChange! < -0.02 && t.bookFees! > 0.25 * base.feeRate);
  }
  const gap = replay([[200, 200, 199], [160, 170, 159]]).trades[0]!;
  assert.equal(gap.exitPrice, 160 * 0.999);
  assert.equal(gap.exitReason, "stop");
});

test("trail arms on net profit only and waits for a real print to fill", () => {
  const noTrail = replay([[100, 105, 99], [105, 102, 101], [103, 103, 102]]).trades[0]!;
  assert.equal(noTrail.exitReason, "end");
  const trail = replay([[100, 106, 99], [106, 103, 102], [103, 103, 103, 0], [102, 105, 101]]).trades[0]!;
  assert.equal(trail.exitReason, "profit_trail");
  assert.equal(trail.exitIndex, n + 3);
  assert.equal(trail.exitPrice, 102 * 0.999);
  assert.match(trail.exitDetail!, /peak 5\.3000%, floor 3\.1800%/);
});
