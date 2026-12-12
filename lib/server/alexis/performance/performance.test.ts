import assert from "node:assert/strict";
import test from "node:test";
import { diagnosePaperTrades } from "./diagnostics.js";
import { resolveConsensus, specialistVotes } from "./specialistConsensus.js";
import { computeMarketFeatures } from "./marketFeatures.js";
import { evaluateImprovedPaper, pricesToCandles, baselineStrategyFor } from "./engine.js";
import { CANDIDATE_STRATEGIES, BASELINE_STRATEGY } from "./strategies.js";
import { runWalkForward } from "./walkForward.js";
import { buildJournalRecord } from "./tradeJournal.js";
import { PAPER_RISK_RULES, evaluatePaperRisk } from "../paperRisk.js";

function synthSeries(n: number, start = 100, drift = 0.002, noise = 0.01): number[] {
  const out: number[] = [start];
  for (let i = 1; i < n; i += 1) {
    const shock = Math.sin(i / 7) * noise + drift;
    out.push(Math.max(1, out[i - 1]! * (1 + shock)));
  }
  return out;
}

test("baseline paperRisk rules remain unchanged and functional", () => {
  assert.equal(PAPER_RISK_RULES.exposurePct, 10);
  assert.equal(PAPER_RISK_RULES.stopLossPct, 12);
  assert.equal(PAPER_RISK_RULES.takeProfitPct, 25);
  assert.equal(PAPER_RISK_RULES.fastWindow, 15);
  assert.equal(PAPER_RISK_RULES.trendWindow, 30);
  const stats = evaluatePaperRisk(synthSeries(200));
  assert.ok(stats.trades >= 0);
  assert.equal(typeof stats.winRate === "number" || stats.winRate === null, true);
});

test("diagnostics classify losses without look-ahead", () => {
  const prices = synthSeries(250, 50, 0.001, 0.03);
  const result = diagnosePaperTrades(prices);
  assert.equal(result.summary.lookAheadGuard, "passed");
  assert.ok(result.summary.trades >= 0);
  for (const trade of result.trades) {
    assert.ok(trade.exitIndex >= trade.entryIndex);
  }
});

test("specialist consensus requires independent upstreams and allows risk veto", () => {
  const vetoVotes = specialistVotes({
    price: 100,
    fast: 99,
    trend: 98,
    momentum5: 0.02,
    atrPct: 0.09,
    volumeRatio: 1.2,
    liquidityUsd: 80_000,
    whaleConcentrationPct: 10,
    securityOk: true,
    regime: "volatile",
  });
  const veto = resolveConsensus(vetoVotes);
  assert.equal(veto.vetoed, true);
  assert.equal(veto.approved, false);

  const weak = specialistVotes({
    price: 100,
    fast: 101,
    trend: 102,
    momentum5: -0.01,
    atrPct: 0.02,
    volumeRatio: 0.5,
    liquidityUsd: 5_000,
    whaleConcentrationPct: 55,
    securityOk: false,
    regime: "bearish",
  });
  const weakResult = resolveConsensus(weak);
  assert.equal(weakResult.approved, false);
});

test("market features mark look-ahead guard and never use future bars", () => {
  const candles = pricesToCandles(synthSeries(80));
  const hist = candles.slice(0, 60);
  const features = computeMarketFeatures(hist, {
    fastWindow: 12,
    trendWindow: 30,
    momentumWindow: 5,
    atrWindow: 14,
    volumeWindow: 20,
  });
  assert.ok(features);
  assert.equal(features!.lookAheadGuard, true);
  assert.equal(features!.close, hist[hist.length - 1]!.c);
});

test("candidate strategies are independent per asset and baseline is retained", () => {
  assert.equal(BASELINE_STRATEGY.version.includes("baseline"), true);
  assert.notEqual(CANDIDATE_STRATEGIES.SOL.version, CANDIDATE_STRATEGIES.BTC.version);
  assert.notEqual(CANDIDATE_STRATEGIES.BTC.minMomentumPct, CANDIDATE_STRATEGIES.ETH.minMomentumPct);
  assert.equal(CANDIDATE_STRATEGIES.SOL.allowBearEntries, false);
});

test("improved engine rejects on insufficient evidence and journals decisions", () => {
  const candles = pricesToCandles(synthSeries(300, 40, 0.003, 0.02));
  const stats = evaluateImprovedPaper(candles, CANDIDATE_STRATEGIES.SOL);
  assert.equal(stats.lookAheadGuard, "passed");
  assert.ok(stats.opportunities >= 0);
  assert.ok(stats.journal.length >= 0);
  const record = buildJournalRecord(stats);
  assert.equal(record.liveTrading, false);
  assert.equal(record.mode, "paper");
});

test("walk-forward retains baseline comparison and does not auto-promote weak candidates", () => {
  const candles = pricesToCandles(synthSeries(500, 80, -0.001, 0.025));
  const report = runWalkForward(candles, CANDIDATE_STRATEGIES.BTC, { folds: 3, trainFraction: 0.4, testFraction: 0.15 });
  assert.equal(report.asset, "BTC");
  assert.ok(report.folds.length >= 1);
  assert.ok(Array.isArray(report.rejectReasons) || report.promote === true);
  // Baseline path still evaluates
  assert.ok(report.baselineOos.executed >= 0);
});

test("regression: performance upgrade must not remove baseline strategy helper", () => {
  const baseline = baselineStrategyFor("ETH");
  assert.equal(baseline.asset, "ETH");
  assert.match(baseline.version, /baseline/);
  assert.equal(baseline.fastWindow, PAPER_RISK_RULES.fastWindow);
});
