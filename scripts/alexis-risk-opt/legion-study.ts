/**
 * Scores every analyst. Horizon and trust are chosen on 2022-2024 only, then checked once on 2025-2026.
 * Run: npx tsx scripts/alexis-risk-opt/legion-study.ts
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { buildMarket, buildSeries, REGIMES, type Series } from "../../lib/server/alexis/legion/analysts";
import { ANALYSTS, collectCalls, driftFor, healthCheck, HORIZONS, scoreCalls, standing, type Call, type Horizon } from "../../lib/server/alexis/legion/scoring";

const dir = ".alexis-intelligence/history";
const OUT = "docs/testing-reports/alexis-legion-20261222";
mkdirSync(OUT, { recursive: true });
const all: Record<string, Series> = {};
for (const f of readdirSync(dir)) all[f.replace(".json", "")] = buildSeries(JSON.parse(readFileSync(`${dir}/${f}`, "utf8")));
const market = buildMarket(all);
const SPLIT = Date.UTC(2025, 0, 1) / 1000;
const drifts = Object.fromEntries(HORIZONS.map((h) => [h, Object.fromEntries(Object.entries(all).map(([a, s]) => [a, driftFor(s, h)]))]));
const r = (x: number | null, d = 2) => (x == null ? null : +x.toFixed(d));
const board = ANALYSTS.map((a) => {
  const health = healthCheck(a, all, market);
  const byH = HORIZONS.map((h) => {
    const calls = Object.entries(all).flatMap(([asset, s]) => collectCalls(a, asset, s, market, h, drifts[h]![asset]));
    // A training call must also finish before the split.
    return { h, train: calls.filter((c) => c.t + (h + 1) * 3600 < SPLIT), test: calls.filter((c) => c.t >= SPLIT) };
  });
  const best = byH.map((x) => ({ ...x, s: scoreCalls(x.train, x.h) })).sort((x, y) => (y.s.tStat ?? -99) - (x.s.tStat ?? -99))[0]!;
  const test = scoreCalls(best.test, best.h);
  const group = (rows: Call[], key: (c: Call) => string, keys: readonly string[]) => Object.fromEntries(keys.map((k) => { const s = scoreCalls(rows.filter((c) => key(c) === k), best.h as Horizon); return [k, { calls: s.calls, hit: r(s.hitRate), net: r(s.meanNetPct), t: r(s.tStat, 1) }]; }));
  return { id: a.id, name: a.name, division: a.division, side: a.side, reads: a.reads, horizonHours: best.h, health: { ...health, fireRate: r(health.fireRate, 4), abstainRate: r(health.abstainRate, 4) },
    train: best.s, trainStanding: standing(a.side, best.s, health), test, testStanding: standing(a.side, test, health),
    testByRegime: group(best.test, (c) => c.regime, REGIMES), testByAsset: group(best.test, (c) => c.asset, Object.keys(all)) };
});
writeFileSync(`${OUT}/ANALYST_LEADERBOARD.json`, JSON.stringify({ generatedAt: new Date().toISOString(), split: "2025-01-01", bars: Object.fromEntries(Object.entries(all).map(([a, s]) => [a, s.t.length])), board }, null, 1));
for (const b of board.sort((x, y) => (y.test.tStat ?? -99) - (x.test.tStat ?? -99)))
  console.log(b.id, b.name.padEnd(20), `${b.horizonHours}h`.padEnd(5), "TRAIN n", b.train.calls, "hit", r(b.train.hitRate), "net", r(b.train.meanNetPct), "t", r(b.train.tStat, 1), b.trainStanding.status, "| TEST n", b.test.calls, "hit", r(b.test.hitRate), "net", r(b.test.meanNetPct), "PF", r(b.test.profitFactor), "t", r(b.test.tStat, 1), b.testStanding.status, "err", b.health.errors);
