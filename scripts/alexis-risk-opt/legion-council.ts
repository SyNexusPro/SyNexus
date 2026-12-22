/**
 * The whole Legion voting together. Vote threshold and exit plan are chosen on 2022-2024, then judged once on 2025-2026.
 * Run after legion-study.ts: npx tsx scripts/alexis-risk-opt/legion-council.ts
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { buildMarket, buildSeries, REGIMES, type Series } from "../../lib/server/alexis/legion/analysts";
import { councilStats, replayCouncil, voteMatrix, type CouncilTrade, type ExitPlan } from "../../lib/server/alexis/legion/council";

const dir = ".alexis-intelligence/history";
const OUT = "docs/testing-reports/alexis-legion-20261222";
const all: Record<string, Series> = {};
for (const f of readdirSync(dir)) all[f.replace(".json", "")] = buildSeries(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
const market = buildMarket(all);
const votes = Object.fromEntries(Object.entries(all).map(([a, s]) => [a, voteMatrix(s, market)]));
const SPLIT = Date.UTC(2025, 0, 1) / 1000, END = Math.max(...Object.values(all).map((s) => s.t.at(-1)!));
const trail = { armPct: 5, retain: 0.6 };
const plans: ExitPlan[] = [
  { name: "time only", stopPct: 8, sellVotes: null, maxHours: 168, targetPct: null, trail: null },
  { name: "sell votes 2", stopPct: 8, sellVotes: 2, maxHours: 336, targetPct: null, trail: null },
  { name: "sell votes 3", stopPct: 8, sellVotes: 3, maxHours: 336, targetPct: null, trail: null },
  { name: "trail", stopPct: 8, sellVotes: null, maxHours: 336, targetPct: null, trail },
  { name: "trail + sell votes 3", stopPct: 8, sellVotes: 3, maxHours: 336, targetPct: null, trail },
  { name: "tight stop + sell votes 3", stopPct: 4, sellVotes: 3, maxHours: 336, targetPct: null, trail },
  { name: "high win rate: 2% target, 8% stop", stopPct: 8, sellVotes: null, maxHours: 336, targetPct: 2, trail: null },
  { name: "high win rate: 3% target, 8% stop", stopPct: 8, sellVotes: null, maxHours: 336, targetPct: 3, trail: null },
];
const run = (net: number, plan: ExitPlan, from: number, to: number): CouncilTrade[] => Object.entries(all).flatMap(([a, s]) => replayCouncil(a, s, votes[a]!, net, plan, from, to));
const grid = [2, 3, 4, 5, 6].flatMap((net) => plans.map((plan) => ({ net, plan, train: councilStats(run(net, plan, 0, SPLIT)) })));
const eligible = grid.filter((g) => g.train.trades >= 60).sort((a, b) => (b.train.tStat ?? -99) - (a.train.tStat ?? -99));
const pick = eligible[0]!;
const testTrades = run(pick.net, pick.plan, SPLIT, END);
const test = councilStats(testTrades);
const DAY = 86_400;
const windows = Object.fromEntries([1, 7, 30, 90, 365].map((d) => [`${d}d`, councilStats(run(pick.net, pick.plan, END - d * DAY, END + 1))]));
const agent: Record<string, { right: number; wrong: number }> = {};
for (const t of testTrades) { for (const a of t.right) (agent[a] ??= { right: 0, wrong: 0 }).right += 1; for (const a of t.wrong) (agent[a] ??= { right: 0, wrong: 0 }).wrong += 1; }
// Exits do not depend on cost, so the same trades can be repriced. 0.42% is the measured round trip with a margin.
const cheaper = (rows: CouncilTrade[]) => rows.map((t) => ({ ...t, netPct: t.netPct + 0.7 - 0.42 }));
const repriced = [2, 3, 4, 5, 6].flatMap((net) => plans.map((plan) => ({ net, plan: plan.name, train: councilStats(cheaper(run(net, plan, 0, SPLIT))), test: councilStats(cheaper(run(net, plan, SPLIT, END))) })));
const four = (rows: CouncilTrade[]) => rows.filter((t) => ["SOL", "BTC", "ETH", "BONK"].includes(t.asset));
const report = {
  atMeasuredCost: { note: "0.42% round trip. Real quotes exist for SOL, BTC, ETH and BONK only.", rules: repriced, profitableInTest: repriced.filter((r) => (r.test.meanNetPct ?? -1) > 0).length, profitableInBoth: repriced.filter((r) => (r.test.meanNetPct ?? -1) > 0 && (r.train.meanNetPct ?? -1) > 0).map((r) => `${r.net} votes, ${r.plan}`), bestTestT: Math.max(...repriced.map((r) => r.test.tStat ?? -99)), chosenRuleFourMarkets: councilStats(four(cheaper(testTrades))) },
  generatedAt: new Date().toISOString(), split: "2025-01-01", dataEnd: new Date(END * 1000).toISOString(),
  chosenOnTraining: { netVotes: pick.net, plan: pick.plan }, train: pick.train, test,
  testByRegime: Object.fromEntries(REGIMES.map((x) => [x, councilStats(testTrades.filter((t) => t.regime === x))])),
  testByAsset: Object.fromEntries(Object.keys(all).map((a) => [a, councilStats(testTrades.filter((t) => t.asset === a))])),
  testExitReasons: Object.fromEntries([...new Set(testTrades.map((t) => t.exitReason))].map((x) => [x, testTrades.filter((t) => t.exitReason === x).length])),
  profitTurnedLoss: testTrades.filter((t) => t.bestPct >= 3 && t.netPct < 0).length,
  hindsight: { note: "Uses prices after the decision. Review only, never an input.", meanBetterEntryPct: testTrades.reduce((a, t) => a + t.betterEntryPct, 0) / (testTrades.length || 1), meanBetterExitPct: testTrades.reduce((a, t) => a + t.betterExitPct, 0) / (testTrades.length || 1) },
  agentVotes: agent,
  recentReplays: { note: "Replays over past windows. They are not forward paper runs.", ...windows },
  everyRuleOnBoth: grid.map((g) => ({ net: g.net, plan: g.plan.name, train: g.train, test: councilStats(run(g.net, g.plan, SPLIT, END)) })),
};
writeFileSync(`${OUT}/COUNCIL.json`, JSON.stringify(report, null, 1));
writeFileSync(`${OUT}/COUNCIL_TEST_TRADES.json`, JSON.stringify(testTrades));
const f = (s: any) => `n=${s.trades} win=${s.winRate == null ? "-" : (100 * s.winRate).toFixed(0) + "%"} net=${s.meanNetPct?.toFixed(2)} PF=${s.profitFactor?.toFixed(2)} t=${s.tStat?.toFixed(1)} book=${s.bookReturnPct.toFixed(1)}% dd=${s.maxDrawdownPct.toFixed(1)}%`;
console.log("at 0.70%: profitable in test", report.everyRuleOnBoth.filter((r) => (r.test.meanNetPct ?? -1) > 0).length, "of", grid.length, "| at 0.42%:", JSON.stringify({ ...report.atMeasuredCost, rules: undefined }));
console.log("PICK", pick.net, pick.plan.name, "\ntrain", f(pick.train), "\ntest", f(test), JSON.stringify({ avgWin: test.avgWinPct, avgLoss: test.avgLossPct, capture: test.exitCapture, ptl: report.profitTurnedLoss, hs: report.hindsight }));
for (const [k, v] of Object.entries({ ...report.testByRegime, ...report.testByAsset, ...windows })) console.log(k.padEnd(10), f(v));
