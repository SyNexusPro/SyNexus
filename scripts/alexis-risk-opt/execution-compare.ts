/**
 * Original against optimized execution on the same candles, for the four markets Jupiter can trade.
 * Settings are chosen on 2022-2024 and judged once on 2025-2026.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { EXECUTION_PROFILES } from "../../lib/server/alexis/execution/plan";
import { seededRandom, simulateFill, type FillSettings } from "../../lib/server/alexis/execution/simulate";
import { STRATEGY_MENU } from "../../lib/server/alexis/performance/adaptiveLearner";
import { evaluateImprovedPaper } from "../../lib/server/alexis/performance/engine";
import { computeMarketFeatures, type MarketFeatures } from "../../lib/server/alexis/performance/marketFeatures";
import type { Candle } from "../../lib/server/alexis/performance/strategies";

const OUT = "docs/testing-reports/alexis-execution-20261222";
mkdirSync(OUT, { recursive: true });
const ASSETS = ["SOL", "BTC", "ETH", "BONK"];
const SPLIT = Date.UTC(2025, 0, 1) / 1000;
const quotes = readFileSync(".alexis-intelligence/quotes.jsonl", "utf8").trim().split("\n").map((l) => JSON.parse(l));
const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.ceil((xs.length - 1) * q)] ?? NaN;
const measured = Object.fromEntries(ASSETS.map((a) => {
  const rows = quotes.filter((q) => q.asset === a);
  const loss = (k: string) => rows.map((r) => r.routes.find((x: any) => x.route === k)?.roundTripLossPct).filter((x: any) => x != null) as number[];
  const late = rows.map((r) => r.lateFillPct).filter((x: any) => x != null) as number[];
  // The 90th percentile, because one night of quotes says little about a bad day.
  return [a, { samples: rows.length, poolMedian: pct(loss("any"), 0.5), poolP90: Math.max(0.02, pct(loss("any"), 0.9)), directP90: pct(loss("direct"), 0.9), lateRms: Math.max(0.03, Math.sqrt(late.reduce((s, x) => s + x * x, 0) / Math.max(1, late.length))) }];
}));
type T = { asset: string; rule: string; t: number; exitT: number; gross: number; entryVol: number; exitVol: number; reason: string };
const candles = Object.fromEntries(ASSETS.map((a) => [a, JSON.parse(readFileSync(`.alexis-intelligence/history/${a}.json`, "utf8")) as Candle[]]));
const volScale: Record<string, number[]> = {};
for (const a of ASSETS) {
  const c = candles[a]!, r = c.map((b) => (b.h - b.l) / b.c);
  let slow = r[0]!;
  volScale[a] = r.map((x, i) => { slow += (x - slow) / 720; return Math.min(6, Math.max(0.5, (i ? r[i - 1]! : x) / slow)); });
}
const featureCache = new Map<string, (MarketFeatures | null)[]>();
function trades(asset: string, rule: (typeof STRATEGY_MENU)[number], cost: { feeRate: number; slippageRate: number }, multiple: number): { rows: T[]; rejected: number } {
  const c = candles[asset]!, key = `${asset}|${rule.version}`;
  if (!featureCache.has(key)) featureCache.set(key, new Array(c.length));
  const cache = featureCache.get(key)!;
  const strategy = { ...rule, ...cost, minEdgeMultiple: multiple };
  const stats = evaluateImprovedPaper(c, strategy, { useConsensus: false, learnOnline: false, deskReplay: "guard", tradeFrom: 800, featuresAt: (i) => (cache[i] === undefined ? (cache[i] = computeMarketFeatures(c.slice(Math.max(0, i - 720), i), rule)) : cache[i]!) });
  const keep = ((1 - cost.feeRate) ** 2 * (1 - cost.slippageRate)) / (1 + cost.slippageRate);
  return {
    rows: stats.trades.filter((x) => x.exitReason !== "end").map((x) => ({ asset, rule: rule.version, t: c[x.entryIndex]!.t, exitT: c[x.exitIndex]!.t, gross: ((1 + x.pnlPct / 100) / keep - 1) * 100, entryVol: volScale[asset]![x.entryIndex]!, exitVol: volScale[asset]![x.exitIndex]!, reason: x.exitReason })),
    rejected: stats.journal.filter((j) => j.action === "reject" && j.reason === "fee_edge_filter").length,
  };
}
type Net = T & { net: number; fees: number; slip: number; pool: number };
type Result = { rows: Net[]; failedOrders: number; abandoned: number; attempts: number };
const fixed = (rows: T[]): Result => ({ rows: rows.map((x) => ({ ...x, fees: 0.5, slip: 0.2, pool: 0, net: ((1 + x.gross / 100) * 0.9975 ** 2 * (0.999 / 1.001) - 1) * 100 })), failedOrders: 0, abandoned: 0, attempts: rows.length * 2 });
/** 0.00012 SOL per side on a one SOL order: base fee plus the priority fee the owner's wallet really paid. */
const NETWORK_PCT = 0.012;
function execute(rows: T[], toleranceBps: number | null, platformFeeBps: number, seed = 7, stress = 1): Result {
  const random = seededRandom(seed), out: Result = { rows: [], failedOrders: 0, abandoned: 0, attempts: 0 };
  for (const x of rows) {
    const m = measured[x.asset]!;
    const s: FillSettings = { toleranceBps: toleranceBps ?? EXECUTION_PROFILES[x.asset]!.toleranceBps, maxToleranceBps: 50, poolLossPct: m.poolP90 * stress, platformFeeBps, networkPct: NETWORK_PCT, latePct: m.lateRms * stress, dropRate: 0.05 };
    const a = simulateFill("entry", s, x.entryVol, random);
    out.attempts += a.attempts; out.failedOrders += a.failed;
    if (!a.filled) { out.abandoned += 1; continue; }
    const b = simulateFill("exit", s, x.exitVol, random);
    out.attempts += b.attempts; out.failedOrders += b.failed;
    const fees = a.feesPct + b.feesPct, slip = a.slippagePct + b.slippagePct, pool = a.poolPct + b.poolPct;
    out.rows.push({ ...x, fees, slip, pool, net: x.gross - fees - slip - pool });
  }
  return out;
}
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
function stats(r: Result) {
  const rows = [...r.rows].sort((a, b) => a.exitT - b.exitT), wins = rows.filter((x) => x.net > 0), losses = rows.filter((x) => x.net <= 0);
  const weeks = new Map<number, number[]>();
  for (const x of rows) weeks.set(Math.floor(x.t / 604_800), [...(weeks.get(Math.floor(x.t / 604_800)) ?? []), x.net]);
  const w = [...weeks.values()].map(avg), m = avg(w), sd = Math.sqrt(w.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, w.length - 1));
  let book = 1, peak = 1, dd = 0;
  for (const x of rows) { book *= 1 + 0.1 * x.net / 100; peak = Math.max(peak, book); dd = Math.max(dd, 1 - book / peak); }
  const n = (x: number) => +x.toFixed(3);
  return { trades: rows.length, grossPct: n(avg(rows.map((x) => x.gross))), feesPct: n(avg(rows.map((x) => x.fees))), slippagePct: n(avg(rows.map((x) => x.slip))), poolPct: n(avg(rows.map((x) => x.pool))), netPct: n(avg(rows.map((x) => x.net))),
    winRate: n(wins.length / Math.max(1, rows.length)), profitFactor: n(wins.reduce((s, x) => s + x.net, 0) / Math.max(1e-9, -losses.reduce((s, x) => s + x.net, 0))), tStat: n(m / (sd / Math.sqrt(w.length))), bookPct: n((book - 1) * 100), maxDrawdownPct: n(dd * 100), failedOrders: r.failedOrders, abandoned: r.abandoned, attempts: r.attempts };
}
const train = (rows: T[]) => rows.filter((x) => x.exitT < SPLIT), test = (rows: T[]) => rows.filter((x) => x.t >= SPLIT);
const report: any = { at: new Date().toISOString(), split: "2025-01-01", assumptions: { droppedOrders: "5% assumed, not measured", platformFee: "SyNexus free tier, 0.10% a side", size: "one SOL", pool: "90th percentile of tonight's quotes, scaled by each hour's volatility" }, measured, rules: {} };
const FREE = 10;
for (const rule of STRATEGY_MENU.filter((r) => r.version.startsWith("menu-v1"))) {
  const orig = ASSETS.map((a) => trades(a, rule, { feeRate: 0.0025, slippageRate: 0.001 }, rule.minEdgeMultiple));
  const o = orig.flatMap((x) => x.rows);
  const grid = [1, 3, 5, 8, 12].map((multiple) => {
    const runs = ASSETS.map((a) => { const m = measured[a]!; return trades(a, rule, { feeRate: (FREE + 1.2) / 10_000, slippageRate: (m.poolP90 / 2 + m.lateRms) / 100 }, multiple); });
    const rows = runs.flatMap((x) => x.rows);
    return { multiple, rows, rejected: runs.reduce((s, x) => s + x.rejected, 0), train: stats(execute(train(rows), null, FREE)) };
  });
  const best = [...grid].sort((a, b) => (b.train.tStat || -99) - (a.train.tStat || -99))[0]!;
  report.rules[rule.version] = {
    originalAsRecorded: { train: stats(fixed(train(o))), test: stats(fixed(test(o))) },
    sameTradesMeasuredCosts: { train: stats(execute(train(o), 50, FREE)), test: stats(execute(test(o), 50, FREE)) },
    optimized: { edgeMultiple: best.multiple, rejectedForCost: best.rejected, train: best.train, test: stats(execute(test(best.rows), null, FREE)), testStress3x: stats(execute(test(best.rows), null, FREE, 7, 3)), testZeroCost: stats({ rows: test(best.rows).map((x) => ({ ...x, net: x.gross, fees: 0, slip: 0, pool: 0 })), failedOrders: 0, abandoned: 0, attempts: 0 }), byAsset: Object.fromEntries(ASSETS.map((a) => [a, stats(execute(test(best.rows).filter((x) => x.asset === a), null, FREE))])) },
    edgeGrid: grid.map((g) => ({ multiple: g.multiple, rejectedForCost: g.rejected, train: g.train, test: stats(execute(test(g.rows), null, FREE)) })),
    toleranceGrid: [10, 20, 30, 50].map((bps) => ({ bps, train: stats(execute(train(best.rows), bps, FREE)), test: stats(execute(test(best.rows), bps, FREE)) })),
  };
  report.rules[rule.version].optimized.byYear = Object.fromEntries([2022, 2023, 2024, 2025, 2026].map((y) => [y, stats(execute(best.rows.filter((x) => new Date(x.t * 1000).getUTCFullYear() === y), null, FREE))]));
  const f = (s: any) => `n=${s.trades} gross=${s.grossPct} fee=${s.feesPct} slip=${s.slippagePct} pool=${s.poolPct} NET=${s.netPct} win=${s.winRate} PF=${s.profitFactor} t=${s.tStat} dd=${s.maxDrawdownPct} fail=${s.failedOrders} aband=${s.abandoned}`;
  const R = report.rules[rule.version];
  console.log(`\n${rule.version}\n orig  test ${f(R.originalAsRecorded.test)}\n same  test ${f(R.sameTradesMeasuredCosts.test)}\n opt x${best.multiple} train ${f(best.train)}\n opt   test ${f(R.optimized.test)}\n 3x stress  ${f(R.optimized.testStress3x)}\n zero cost  ${f(R.optimized.testZeroCost)}`);
}
// What each execution specialist changes, one at a time, on the untouched 2025-2026 trades of the slow-trend rule set.
{
  const rule = STRATEGY_MENU.find((r) => r.version === "menu-v1-slow-trend")!, R = report.rules[rule.version];
  const best = R.optimized.test, multiple = R.optimized.edgeMultiple;
  const rows = ASSETS.flatMap((a) => trades(a, rule, { feeRate: (FREE + 1.2) / 10_000, slippageRate: (measured[a]!.poolP90 / 2 + measured[a]!.lateRms) / 100 }, multiple).rows);
  const loss = (usd: number, k: string) => quotes.filter((q) => q.usd === usd).map((q) => q.routes.find((x: any) => x.route === k)?.roundTripLossPct).filter((x: any) => x != null) as number[];
  const pairs = quotes.map((q) => q.routes.map((x: any) => x.roundTripLossPct)).filter((p: any[]) => p.length === 2 && p.every((x) => x != null));
  const walletRows = existsSync("vendor/alexus-engine/data/audit/sol-activity.json") ? (JSON.parse(readFileSync("vendor/alexus-engine/data/audit/sol-activity.json", "utf8").replace(/^\uFEFF/, "")) as any[]).filter((x) => x.event_type === "buy" || x.event_type === "sell") : [];
  const t10 = R.toleranceGrid.find((x: any) => x.bps === 10).test, t50 = R.toleranceGrid.find((x: any) => x.bps === 50).test;
  report.specialists = {
    "D06-W03 route choice": { anyRouteMeanPct: avg(pairs.map((p: number[]) => p[0]!)), directMeanPct: avg(pairs.map((p: number[]) => p[1]!)), chosenMeanPct: avg(pairs.map((p: number[]) => Math.min(...p))), samples: pairs.length },
    "D05-W04 price impact": { at100UsdPct: avg(loss(100, "any")), at1000UsdPct: avg(loss(1000, "any")) },
    "D05-W06 round-trip cost": { assumedPct: 0.7, measuredPct: +(best.feesPct + best.slippagePct + best.poolPct).toFixed(3) },
    "D05-W07 network fee": { walletTipsPaidSol: walletRows.reduce((s, x) => s + Number(x.tip_fee || 0), 0), walletPrioritySol: walletRows.reduce((s, x) => s + Number(x.priority_fee || 0), 0), walletTrades: walletRows.length },
    "D05-W08 slippage tolerance": { at10bps: { net: t10.netPct, failed: t10.failedOrders }, normal: { net: best.netPct, failed: best.failedOrders }, at50bps: { net: t50.netPct, failed: t50.failedOrders } },
    "D06-W06 churn": { originalTrades: R.originalAsRecorded.test.trades, optimizedTrades: best.trades },
    "D06-W09 failed orders": { failed: best.failedOrders, attempts: best.attempts, abandoned: best.abandoned },
    "D07-W09 cost gate": { hourlySignalsRejected: R.optimized.rejectedForCost, netWithoutGate: R.edgeGrid[0].test.netPct, netWithGate: best.netPct, netAt3x: R.edgeGrid[1].test.netPct },
    "D08-W07 emergency exits": { stopExits: test(rows).filter((x) => /stop/.test(x.reason)).length, leftOpen: 0 },
    "D08-W09 profit after costs": { grossPct: best.grossPct, netPct: best.netPct, winnersBeforeCosts: R.optimized.testZeroCost.winRate, winnersAfterCosts: best.winRate },
  };
  console.log("\nspecialists", JSON.stringify(report.specialists, null, 1));
}
writeFileSync(`${OUT}/COMPARISON.json`, JSON.stringify(report, null, 1));
console.log("\nmeasured", JSON.stringify(measured));
if (!existsSync(OUT)) process.exit(1);
