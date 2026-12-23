import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ANALYSTS, buildMarket, buildSeries, WARMUP } from "./analysts.js";
import { DRILLS, EXECUTION_TEAM, NOT_WORKING, runLegionDrills } from "./drills.js";
import { analystAdvice, emptyLedger, leaderboard, recordHour, RETEST_HOURS, reviewTrade } from "./ledger.js";
import { standing, TRUST_T, type Call } from "./scoring.js";
import { buildMyrmidonRoster } from "../myrmidon/inventory.js";
import { seededRandom } from "../execution/simulate.js";
import type { Candle } from "../performance/strategies.js";

function candles(n: number, seed = 1): Candle[] {
  const r = seededRandom(seed);
  let p = 100;
  return Array.from({ length: n }, (_, i) => {
    const o = p;
    p *= 1 + (r() - 0.5) * 0.02;
    return { t: 1_700_000_000 - (1_700_000_000 % 3600) + i * 3600, o, h: Math.max(o, p) * 1.003, l: Math.min(o, p) * 0.997, c: p, v: 100 + r() * 100 };
  });
}

describe("Legion analysts", () => {
  it("never read the future", () => {
    const bars = candles(1_100);
    const full = buildSeries(bars), cut = buildSeries(bars.slice(0, 901));
    const mFull = buildMarket({ BTC: full }), mCut = buildMarket({ BTC: cut });
    for (const a of ANALYSTS) for (let i = WARMUP; i <= 900; i += 1) assert.equal(a.signal(full, i, mFull), a.signal(cut, i, mCut), `${a.id} at ${i}`);
  });

  it("earn influence from significant evidence, not from win rate", () => {
    const health = { errors: 0, checks: 0, fireRate: 0.5 };
    const score = { calls: 500, weeks: 100, hitRate: 0.84, meanNetPct: -0.3, profitFactor: 0.8, liftPct: 0.1, liftLow: -1, tStat: TRUST_T + 1, worstRunPct: 1 };
    assert.equal(standing("buy", score, health).influence, 0, "a high win rate that loses money earns nothing");
    assert.equal(standing("buy", { ...score, meanNetPct: 0.5 }, health).status, "trusted");
    assert.equal(standing("buy", { ...score, meanNetPct: 0.5, weeks: 10 }, health).status, "probation");
    assert.equal(standing("buy", { ...score, meanNetPct: 0.5 }, { ...health, errors: 1 }).status, "quarantined");
  });
});

describe("Legion ledger", () => {
  it("judges calls only after their horizon, and starts with no history", () => {
    const bars = candles(1_300), ledger = emptyLedger(0);
    assert.deepEqual(recordHour(ledger, { SOL: bars.slice(0, 1_000) }, 0).closed, 0);
    const opened = Object.values(ledger.open).flat();
    assert.ok(opened.every((c) => c.t === bars[999]!.t));
    let closed = 0;
    for (let n = 1_001; n <= 1_300; n += 1) closed += recordHour(ledger, { SOL: bars.slice(0, n) }, n).closed;
    assert.ok(closed > 0);
    assert.ok(leaderboard(ledger).every((r) => r.influence === 0), "a few random calls must not earn influence");
  });

  it("quarantines a faulty analyst and restores it only after a clean day", () => {
    const bars = candles(1_100), ledger = emptyLedger(0);
    let broken = true;
    const faulty = [{ ...ANALYSTS[0]!, signal: () => { if (broken) throw new Error("bad data"); return false; } }];
    recordHour(ledger, { SOL: bars.slice(0, 1_000) }, 1, faulty);
    assert.match(ledger.quarantine.B01!.why, /bad data/);
    assert.equal(leaderboard(ledger).find((r) => r.id === "B01")!.status, "quarantined");
    broken = false;
    for (let k = 1; k < RETEST_HOURS; k += 1) recordHour(ledger, { SOL: bars.slice(0, 1_000 + k) }, 1, faulty);
    assert.ok(ledger.quarantine.B01);
    recordHour(ledger, { SOL: bars.slice(0, 1_000 + RETEST_HOURS) }, 1, faulty);
    assert.equal(ledger.quarantine.B01, undefined);
  });

  it("lets only a trusted sell analyst press for an exit, and ignores stale votes", () => {
    const ledger = emptyLedger(0);
    ledger.votes.SOL = { t: 1_000_000, buy: ["B01"], sell: ["S01"] };
    assert.deepEqual(analystAdvice("SOL", 1_000_100, ledger).exitReasons, []);
    ledger.closed.S01 = Array.from({ length: 200 }, (_, i): Call => ({ asset: "SOL", t: i * 604_800, regime: "bearish", netPct: 2 + (i % 3), liftPct: 2 + (i % 3) }));
    assert.equal(analystAdvice("SOL", 1_000_100, ledger).exitReasons.length, 1);
    assert.deepEqual(analystAdvice("SOL", 1_000_000 + 4 * 3600, ledger), { exitReasons: [] });
  });

  it("reviews a finished trade only when the following day is known", () => {
    const bars = candles(200);
    const at = (i: number) => new Date(bars[i]!.t * 1000).toISOString();
    const trade = { asset: "SOL", openedAt: at(100), at: at(120), entryPriceUsd: bars[100]!.o, exitPriceUsd: bars[120]!.o, netPnlPct: 1 };
    assert.equal(reviewTrade(trade, bars.slice(0, 130)), null);
    assert.ok(reviewTrade(trade, bars)!.betterEntryPct >= 0);
  });
});

describe("Legion roles", () => {
  it("accounts for every role, and every drill passes", () => {
    const results = runLegionDrills();
    assert.equal(results.length, 100);
    assert.deepEqual(results.filter((r) => r.result === "fail"), []);
    for (const a of buildMyrmidonRoster()) assert.ok(DRILLS[a.id] || NOT_WORKING[a.id], `${a.id} has neither a drill nor a reason`);
    assert.equal(Object.keys(EXECUTION_TEAM).length, 10);
    for (const id of Object.keys(EXECUTION_TEAM)) assert.equal(results.find((r) => r.id === id)!.result, "pass");
  });
});
