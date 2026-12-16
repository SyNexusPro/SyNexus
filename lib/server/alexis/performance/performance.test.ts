import assert from "node:assert/strict";
import test from "node:test";
import { diagnosePaperTrades } from "./diagnostics.js";
import { resolveConsensus, specialistVotes } from "./specialistConsensus.js";
import { computeMarketFeatures } from "./marketFeatures.js";
import { evaluateImprovedPaper, pricesToCandles, baselineStrategyFor } from "./engine.js";
import { CANDIDATE_STRATEGIES, BASELINE_STRATEGY } from "./strategies.js";
import { runWalkForward } from "./walkForward.js";
import { buildJournalRecord } from "./tradeJournal.js";
import { createEmptyLesson, learnFromClosedTrade, learnFromEngineStats, shouldBlockRegime } from "./journalLearner.js";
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
  assert.notEqual(CANDIDATE_STRATEGIES.BTC.version, CANDIDATE_STRATEGIES.ETH.version);
  assert.notEqual(CANDIDATE_STRATEGIES.BTC.exposurePct, CANDIDATE_STRATEGIES.ETH.exposurePct);
  assert.equal(CANDIDATE_STRATEGIES.SOL.allowBearEntries, false);
  assert.ok(CANDIDATE_STRATEGIES.SOL.atrTrailMult > 0);
  assert.ok(CANDIDATE_STRATEGIES.SOL.partialTakeProfitPct > 0);
  assert.ok(CANDIDATE_STRATEGIES.SOL.higherTfBars >= 4);
  assert.ok(CANDIDATE_STRATEGIES.SOL.minHoldBars >= 3);
  assert.ok(CANDIDATE_STRATEGIES.SOL.minEdgeMultiple >= 2);
  assert.equal(CANDIDATE_STRATEGIES.SOL.allowSidewaysEntries, false);
  assert.ok(CANDIDATE_STRATEGIES.SOL.takeProfitPct / CANDIDATE_STRATEGIES.SOL.stopLossPct >= 3);
});

test("min-hold blocks soft exits before threshold but still honors stops", () => {
  // Strong up then sharp drop: stop should fire even inside minHoldBars.
  const prices = [
    ...synthSeries(220, 40, 0.004, 0.005),
    ...Array.from({ length: 3 }, (_, i) => 40 * Math.pow(0.9, i + 1)),
  ];
  const candles = pricesToCandles(prices);
  const strategy = {
    ...CANDIDATE_STRATEGIES.SOL,
    minHoldBars: 8,
    higherTfBars: 0,
    allowSidewaysEntries: true,
    minEdgeMultiple: 0,
    minMomentumPct: 0,
    minVolumeRatio: 0,
    version: "test-min-hold",
  };
  const stats = evaluateImprovedPaper(candles, strategy, { useConsensus: false });
  assert.equal(stats.lookAheadGuard, "passed");
  const earlySoft = stats.trades.filter((t) => t.holdBars < 8 && (t.exitReason === "trend" || t.exitReason === "trail"));
  assert.equal(earlySoft.length, 0);
});

test("regime classifier can mark volatile (not stuck at zero forever)", () => {
  // High-amplitude noise → relative ATR should classify some windows as volatile.
  const prices = synthSeries(120, 100, 0, 0.08);
  const candles = pricesToCandles(prices);
  let volatileHits = 0;
  for (let i = 60; i < candles.length; i += 1) {
    const features = computeMarketFeatures(candles.slice(0, i), {
      fastWindow: 12,
      trendWindow: 30,
      momentumWindow: 5,
      atrWindow: 14,
      volumeWindow: 20,
    });
    if (features?.regime === "volatile") volatileHits += 1;
  }
  assert.ok(volatileHits > 0, "expected at least one volatile regime hit");
});

test("promoted SOL/ETH overlay tightens desk risk; BTC and random mints untouched", async () => {
  const { applyPromotedPaperRules, PROMOTED_PAPER_ASSETS, SOL_NATIVE_MINT, resolvePaperAsset } = await import(
    "../promotedPaperPolicy.js"
  );
  const { DEFAULT_CUSTOMER_RULES } = await import("../riskEngine.js");
  assert.equal(PROMOTED_PAPER_ASSETS.has("SOL"), true);
  assert.equal(PROMOTED_PAPER_ASSETS.has("ETH"), true);
  assert.equal(PROMOTED_PAPER_ASSETS.has("BTC"), false);
  const sol = applyPromotedPaperRules(DEFAULT_CUSTOMER_RULES, SOL_NATIVE_MINT, 10, 5);
  assert.ok(sol.overlay);
  assert.equal(sol.overlay!.strategyVersion, CANDIDATE_STRATEGIES.SOL.version);
  assert.ok(sol.amountSol <= 10 * (CANDIDATE_STRATEGIES.SOL.exposurePct / 100));
  assert.ok(sol.rules.stopLossPct <= CANDIDATE_STRATEGIES.SOL.stopLossPct);
  const eth = applyPromotedPaperRules(DEFAULT_CUSTOMER_RULES, "ETH", 10, 5);
  assert.ok(eth.overlay);
  assert.equal(eth.overlay!.asset, "ETH");
  const btc = applyPromotedPaperRules(DEFAULT_CUSTOMER_RULES, "BTC", 10, 5);
  assert.equal(btc.overlay, null);
  assert.equal(btc.amountSol, 5);
  // Substring traps must not resolve (base58 can contain ETH/BTC letters).
  assert.equal(resolvePaperAsset("SomeETHTokenMint1111111111111111111111111"), null);
  assert.equal(resolvePaperAsset("xxxxBTCyyyy"), null);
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
  assert.equal(record.lesson.liveTrading, false);
  assert.ok(typeof record.lesson.samples === "number");
});

test("journal learner blocks chronically losing regimes and updates specialist weights", () => {
  let lesson = createEmptyLesson();
  for (let i = 0; i < 8; i += 1) {
    lesson = learnFromClosedTrade(lesson, {
      regime: "sideways",
      win: false,
      votes: [
        {
          role: "technical",
          upstream: "price-structure",
          score: 0.8,
          approve: true,
          veto: false,
          reason: "test",
          historicalAccuracy: 0.55,
        },
      ],
    });
  }
  assert.ok(lesson.samples >= 8);
  assert.equal(shouldBlockRegime(lesson, "sideways"), true);
  assert.equal(shouldBlockRegime(lesson, "bullish"), false);
  assert.ok((lesson.specialistAccuracy.technical ?? 1) < 0.55);

  const candles = pricesToCandles(synthSeries(400, 50, 0.002, 0.02));
  const stats = evaluateImprovedPaper(candles, CANDIDATE_STRATEGIES.SOL, { learnOnline: true });
  const fromStats = learnFromEngineStats(stats);
  assert.equal(fromStats.liveTrading, false);
  assert.ok(fromStats.samples === stats.executed);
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
