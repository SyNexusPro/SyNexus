/**
 * Replays Alexis's learning process through past candles. Each week she decides using only shadow
 * trades that had already closed. Reports what following her decisions would have done.
 * Run: npx tsx scripts/alexis-risk-opt/adaptive-replay.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { decidePolicy, emptyLearnerState, evidenceFor, learnFromCandles, SHADOW_PRODUCTS, STRATEGY_MENU, type ShadowTrade } from "../../lib/server/alexis/performance/adaptiveLearner";
import type { Candle } from "../../lib/server/alexis/performance/strategies";

const ROOT = "docs/testing-reports/alexis-risk-opt-20261216";
const WEEK = 7 * 86400;
const state = emptyLearnerState();
let start = Infinity;
let end = 0;
for (const asset of Object.keys(SHADOW_PRODUCTS)) {
  const candles = JSON.parse(readFileSync(`${ROOT}/data/${asset}.json`, "utf8")) as Candle[];
  const t0 = Date.now();
  learnFromCandles(state, asset, candles);
  start = Math.min(start, candles[0]!.t);
  end = Math.max(end, candles.at(-1)!.t);
  console.log(asset, candles.length, "bars", Date.now() - t0, "ms");
}
const describe = (rows: ShadowTrade[]) => {
  const wins = rows.filter((r) => r.netPct > 0);
  const gain = wins.reduce((s, r) => s + r.netPct, 0);
  const loss = -rows.filter((r) => r.netPct <= 0).reduce((s, r) => s + r.netPct, 0);
  return { trades: rows.length, winRate: rows.length ? +(100 * wins.length / rows.length).toFixed(1) : null, meanNetPct: rows.length ? +((gain - loss) / rows.length).toFixed(3) : null, profitFactor: loss ? +(gain / loss).toFixed(2) : null };
};
const followed: ShadowTrade[] = [];
const decisions: { week: string; version: string | null; assets: string[] }[] = [];
for (let t = start + 8 * WEEK; t < end; t += WEEK) {
  const policy = decidePolicy(state.trades, t);
  decisions.push({ week: new Date(t * 1000).toISOString().slice(0, 10), version: policy.version, assets: policy.assets });
  if (policy.version) followed.push(...state.trades.filter((x) => x.version === policy.version && policy.assets.includes(x.asset) && x.entryT >= t && x.entryT < t + WEEK));
}
const report = {
  data: `${new Date(start * 1000).toISOString().slice(0, 10)} to ${new Date(end * 1000).toISOString().slice(0, 10)}, 12 assets, hourly, 0.70% round-trip cost`,
  menu: STRATEGY_MENU.map((s) => ({ version: s.version, ...describe(state.trades.filter((t) => t.version === s.version)), latest26w: evidenceFor(state.trades, s.version, end) })),
  adaptive: { ...describe(followed), weeksTotal: decisions.length, weeksStoodAside: decisions.filter((d) => !d.version).length },
  currentPolicy: decidePolicy(state.trades, end),
  decisions,
};
writeFileSync(`${ROOT}/ADAPTIVE_REPLAY.json`, JSON.stringify(report, null, 1));
console.log(JSON.stringify({ ...report, decisions: decisions.filter((d) => d.version) }, null, 1));
