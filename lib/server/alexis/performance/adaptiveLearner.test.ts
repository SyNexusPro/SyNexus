import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { listPaperPositions, openPaperPosition, resetPaperPositionsForTests } from "../division/paperPositions.js";
import { learnMissedHours, restoreAlexisLearning, saveAlexisLearning } from "../learningState.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";
import { applyTeamPaperOutcome, resetTeamLearningForTests, teamLearningSnapshot } from "../teamLearningStore.js";
import {
  activeStrategy, adaptiveLearnerState, decidePolicy, emptyLearnerState, learnFromCandles, setAdaptiveLearnerState,
  STRATEGY_MENU, updatePolicy, type ShadowTrade,
} from "./adaptiveLearner.js";
import { cooldownRemainingMs, noteGuardExit, resetRiskGuardForTests } from "./riskGuard.js";
import type { Candle } from "./strategies.js";

const WEEK = 7 * 86400;
const NOW = 1_800_000_000;
const version = STRATEGY_MENU[0]!.version;
const trades = (net: (week: number, n: number) => number, weeks = 20): ShadowTrade[] =>
  Array.from({ length: weeks * 3 }, (_, i) => {
    const week = Math.floor(i / 3);
    const exitT = NOW - (week + 1) * WEEK + i;
    return { asset: "SOL", version, entryT: exitT - 3600, exitT, netPct: net(week, i) };
  });

test("stands aside on no evidence, losses, thin samples and one lucky week", () => {
  assert.equal(decidePolicy([], NOW).version, null);
  assert.equal(decidePolicy(trades(() => -0.5), NOW).version, null);
  assert.equal(decidePolicy(trades(() => 2, 4), NOW).version, null);
  assert.equal(decidePolicy(trades((week) => (week === 0 ? 60 : -0.5)), NOW).version, null);
});

test("adopts a consistent after-fee edge, then drops it when results turn", () => {
  const state = emptyLearnerState();
  state.trades = trades((week, n) => 1 + (week % 3) * 0.2 + (n % 2) * 0.1);
  assert.equal(updatePolicy(state, NOW), true);
  assert.equal(activeStrategy(state, "SOL")?.version, version);
  assert.equal(activeStrategy(state, "BTC"), null);
  state.trades.push(...trades(() => -4).map((t) => ({ ...t, exitT: t.exitT + 1 })));
  assert.equal(updatePolicy(state, NOW), true);
  assert.equal(activeStrategy(state, "SOL"), null);
  assert.equal(state.revisions.length, 2);
});

test("a decision never uses a trade that had not closed yet", () => {
  assert.equal(decidePolicy(trades(() => 2), NOW - 30 * WEEK).version, null);
});

test("menu keeps losses bounded and never permits bear entries or more than half the wallet", () => {
  assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
  for (const s of STRATEGY_MENU) {
    assert.ok(s.stopLossPct <= 8 && s.exposurePct <= 50 && !s.allowBearEntries && s.feeRate > 0, s.version);
  }
  assert.equal(new Set(STRATEGY_MENU.map((s) => s.version)).size, STRATEGY_MENU.length);
});

test("learning hour by hour gives the same trades as learning all at once", () => {
  const all = (JSON.parse(readFileSync("docs/testing-reports/alexis-risk-opt-20261216/data/SOL.json", "utf8")) as Candle[]).slice(0, 1600);
  const once = emptyLearnerState();
  learnFromCandles(once, "SOL", all);
  const stepped = emptyLearnerState();
  for (let n = 400; n <= all.length; n += 37) learnFromCandles(stepped, "SOL", all.slice(0, n));
  learnFromCandles(stepped, "SOL", all);
  const sort = (rows: ShadowTrade[]) => rows.map((r) => `${r.version}|${r.entryT}|${r.exitT}|${r.netPct}`).sort();
  assert.ok(once.trades.length > 10);
  assert.deepEqual(sort(stepped.trades), sort(once.trades));
});

test("lessons, positions and cooldowns survive a restart, and a damaged file is not ignored", () => {
  const dir = mkdtempSync(join(tmpdir(), "alexis-learning-"));
  const reset = () => {
    resetTeamLearningForTests();
    resetPaperPositionsForTests();
    resetRiskGuardForTests();
    setAdaptiveLearnerState(emptyLearnerState());
  };
  reset();
  applyTeamPaperOutcome({ userId: "t", mint: "m", win: false, regime: "sideways", source: "protect_exit", note: "x", pnlPct: -0.03, amountSol: 1 });
  openPaperPosition({ id: "p1", decisionId: "d1", mint: "m", chain: "solana", amountSol: 1, entryPriceUsd: 50, liquidityUsd: 1, stopLossPct: 8, exposurePct: 10, strategyVersion: version });
  noteGuardExit("SOL");
  adaptiveLearnerState().trades.push(...trades(() => 1, 1));
  saveAlexisLearning(dir);
  reset();
  assert.equal(restoreAlexisLearning(dir), true);
  assert.equal(teamLearningSnapshot().closedTotal, 1);
  assert.equal(listPaperPositions()[0]?.strategyVersion, version);
  assert.ok(cooldownRemainingMs("SOL") > 0);
  assert.equal(adaptiveLearnerState().trades.length, 3);
  writeFileSync(join(dir, "learning-state.json"), "{broken");
  assert.throws(() => restoreAlexisLearning(dir));
  reset();
});

test("a provider failure is reported and learns nothing", async () => {
  setAdaptiveLearnerState(emptyLearnerState());
  const dir = mkdtempSync(join(tmpdir(), "alexis-learning-"));
  const report = await learnMissedHours(dir, NOW, (async () => new Response("no", { status: 500 })) as typeof fetch);
  assert.equal(report.failed.length, 12);
  assert.equal(adaptiveLearnerState().trades.length, 0);
});
