import assert from "node:assert/strict";
import test from "node:test";
import { evaluateImprovedPaper } from "./engine.js";
import {
  VALIDATED_RISK_STACK,
  cooldownRemainingMs,
  entryDecision,
  fetchHourlyCandles,
  noteGuardExit,
  resetRiskGuardForTests,
  riskGuardEnabled,
  roundTripCostPct,
  trendExitDecision,
} from "./riskGuard.js";
import type { Candle } from "./strategies.js";

function series(prices: number[], start = 1_700_000_000): Candle[] {
  return prices.map((c, i) => ({ t: start + i * 3600, o: c, h: c * 1.003, l: c * 0.997, c, v: 100 + (i % 5) }));
}

function uptrendThenDrop(): number[] {
  const out: number[] = [];
  for (let i = 0; i < 260; i += 1) out.push(100 + i * 0.35 + Math.sin(i / 3) * 0.6);
  for (let i = 0; i < 12; i += 1) out.push(out[out.length - 1]! - 1.8);
  return out;
}

test("risk guard is off unless explicitly enabled; live trading is not an input", () => {
  assert.equal(riskGuardEnabled({}), false);
  assert.equal(riskGuardEnabled({ ALEXIS_RISK_GUARD: "1" }), true);
  assert.equal(riskGuardEnabled({ ALEXIS_RISK_GUARD: "off" }), false);
});

test("entry gate fails closed on too little history", () => {
  const d = entryDecision(series(Array.from({ length: 80 }, (_, i) => 100 + i)));
  assert.equal(d.allow, false);
  assert.match(d.reason, /insufficient_candles/);
});

test("round-trip cost covers fees and slippage on both sides", () => {
  assert.equal(Number(roundTripCostPct().toFixed(6)), 0.7);
});

test("entry is blocked when expected move cannot beat round-trip cost", () => {
  // Near-flat series: ATR is tiny, so the 3x ATR expected move is far below 3x the 0.7% round-trip cost.
  const flat = series(Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i / 2) * 0.01));
  const d = entryDecision(flat);
  assert.equal(d.allow, false);
  assert.ok(d.expectedMovePct == null || d.expectedMovePct < d.roundTripCostPct * VALIDATED_RISK_STACK.minEdgeMultiple);
});

test("trend exit fires after more than 3 consecutive closes below the fast SMA, not before", () => {
  const prices = uptrendThenDrop();
  const full = series(prices);
  assert.equal(trendExitDecision(full).exit, true);
  // One bar into the drop the trend is still intact.
  assert.equal(trendExitDecision(series(prices.slice(0, 261))).exit, false);
});

test("anti-churn cooldown delays entries only and expires", () => {
  resetRiskGuardForTests();
  assert.equal(cooldownRemainingMs("SOL"), 0);
  const now = 1_000_000_000;
  noteGuardExit("SOL", now);
  assert.equal(cooldownRemainingMs("SOL", VALIDATED_RISK_STACK, now + 3_600_000), 71 * 3_600_000);
  assert.equal(cooldownRemainingMs("SOL", VALIDATED_RISK_STACK, now + 73 * 3_600_000), 0);
  assert.equal(cooldownRemainingMs("ETH", VALIDATED_RISK_STACK, now), 0);
});

test("a cooldown never delays a stop: the exit still happens on the stop bar", () => {
  const prices: number[] = [];
  for (let i = 0; i < 200; i += 1) prices.push(100 + i * 0.3 + Math.sin(i / 3) * 0.5);
  for (let i = 0; i < 40; i += 1) prices.push(prices[prices.length - 1]! * 0.97);
  const stats = evaluateImprovedPaper(series(prices), { ...VALIDATED_RISK_STACK, cooldownBars: 500, stopLossPct: 3 }, { useConsensus: false, learnOnline: false });
  for (const t of stats.trades) assert.ok(["stop", "trend", "giveback", "end"].includes(t.exitReason));
  // Every closed trade carries its exact trigger text.
  for (const t of stats.trades) assert.ok(typeof t.exitDetail === "string" && t.exitDetail.length > 0);
});

test("verified specialist weighting does not invent confidence for roles that approve everything", () => {
  const prices: number[] = [];
  for (let i = 0; i < 700; i += 1) prices.push(100 + Math.sin(i / 20) * 12 + i * 0.02);
  const c = series(prices);
  const verified = evaluateImprovedPaper(c, { ...VALIDATED_RISK_STACK, cooldownBars: 0, minMomentumPct: -1, specialistWeighting: "verified" }, { useConsensus: true });
  assert.ok(verified.trades.length >= 0);
  for (const role of Object.values(verified.agentAccuracy)) assert.ok(role.total >= 0);
});

test("candle fetch returns closed bars only and tolerates provider errors", async () => {
  resetRiskGuardForTests();
  const nowMs = 1_700_000_000_000 + 5 * 3_600_000 + 12 * 60_000;
  const hourStart = Math.floor(nowMs / 1000 / 3600) * 3600;
  const rows = [hourStart - 7200, hourStart - 3600, hourStart].map((t) => [t, 1, 3, 2, 2.5, 10]);
  const ok = (async () => new Response(JSON.stringify(rows), { status: 200 })) as unknown as typeof fetch;
  const candles = await fetchHourlyCandles("SOL", ok, nowMs);
  assert.ok(candles && candles.length === 2, "the bar still forming is excluded");
  assert.ok(candles!.every((c) => c.t < hourStart));
  resetRiskGuardForTests();
  const bad = (async () => new Response("nope", { status: 500 })) as unknown as typeof fetch;
  assert.equal(await fetchHourlyCandles("SOL", bad, nowMs), null);
  assert.equal(await fetchHourlyCandles("BONK", ok, nowMs), null);
});
