/**
 * Alexis adaptive learner. Paper only.
 *
 * Every closed hour she shadow-tests a fixed menu of reviewed rule sets on real candles, after fees.
 * Shadow results are never counted as paper trades, wins or profit. They only decide which rule set
 * the paper desk may use, or that it should stand aside.
 *
 * What she may change herself: which menu entry is active, and whether an asset may be entered.
 * What she may never change: the menu, position limits, the half-wallet cap, Challenger vetoes, live hard-off.
 */
import { evaluateImprovedPaper } from "./engine.js";
import { computeMarketFeatures } from "./marketFeatures.js";
import { ADJUSTED_PAPER_RISK_STACK, VALIDATED_RISK_STACK } from "./riskGuard.js";
import type { AssetStrategy, Candle } from "./strategies.js";

export const SHADOW_PRODUCTS: Readonly<Record<string, string>> = {
  SOL: "SOL-USD", ETH: "ETH-USD", BTC: "BTC-USD", LINK: "LINK-USD", AVAX: "AVAX-USD", DOGE: "DOGE-USD",
  ADA: "ADA-USD", XRP: "XRP-USD", LTC: "LTC-USD", DOT: "DOT-USD", BONK: "BONK-USD", UNI: "UNI-USD",
};

const NO_TRAIL = { netTrailArmPct: 1_000_000, netTrailRetain: 0.6 } as const;
/** The desk caps every stop at 8%, so the shadow test uses the same stop. */
const DESK_BASE: AssetStrategy = { ...VALIDATED_RISK_STACK, stopLossPct: 8, ...NO_TRAIL, version: "menu-v1-trend" };

/** Reviewed in code, never generated at run time. Adding an entry is a code change. */
export const STRATEGY_MENU: readonly AssetStrategy[] = [
  DESK_BASE,
  { ...DESK_BASE, netTrailArmPct: 5, netTrailRetain: 0.6, version: "menu-v1-net-trail" },
  { ...ADJUSTED_PAPER_RISK_STACK, version: "menu-v1-dynamic-stop" },
  { ...DESK_BASE, allowSidewaysEntries: false, allowVolatileEntries: false, higherTfBars: 4, version: "menu-v1-bull-only" },
  {
    ...DESK_BASE, fastWindow: 48, trendWindow: 168, momentumWindow: 24, minMomentumPct: 0.03,
    confirmExitBars: 6, allowSidewaysEntries: false, allowVolatileEntries: false, version: "menu-v1-slow-trend",
  },
  {
    // Costs from real Jupiter quotes plus the 0.10% platform fee, with a margin: 0.42% a round trip.
    // The study is docs/testing-reports/alexis-execution-20261222. Promising, not proven.
    ...DESK_BASE, feeRate: 0.0011, slippageRate: 0.001, fastWindow: 48, trendWindow: 168, momentumWindow: 24, minMomentumPct: 0.03,
    confirmExitBars: 6, allowSidewaysEntries: false, allowVolatileEntries: false, minEdgeMultiple: 9, version: "menu-v2-slow-trend-selective",
  },
];

export type ShadowTrade = { asset: string; version: string; entryT: number; exitT: number; netPct: number };
export type Policy = { version: string | null; assets: string[]; reason: string; decidedAt: number };
export type LearnerState = {
  schema: 1;
  /** Per asset and rule set: shadow entries are allowed again from this bar time. */
  flatSince: Record<string, number>;
  lastBar: Record<string, number>;
  trades: ShadowTrade[];
  policy: Policy;
  revisions: Policy[];
};

const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;
const FEATURE_LOOKBACK = 720;
/** Evidence older than this no longer votes, so she follows the market she is in. */
export const EVIDENCE_WEEKS = 26;
const MIN_TRADES = 30;
const MIN_WEEKS = 8;
const MIN_ASSET_TRADES = 5;
/** One-sided 95% after correcting for choosing the best of six rule sets. */
const Z = 2.4;

const STAND_ASIDE: Policy = { version: null, assets: [], reason: "No rule set has proven a profit after fees yet.", decidedAt: 0 };

export function emptyLearnerState(): LearnerState {
  return { schema: 1, flatSince: {}, lastBar: {}, trades: [], policy: STAND_ASIDE, revisions: [] };
}

export function warmupBars(strategy: AssetStrategy): number {
  return Math.max(strategy.trendWindow, strategy.atrWindow, strategy.volumeWindow, (strategy.higherTfBars || 1) * strategy.trendWindow) + 2;
}

/** Add the finished shadow trades from candles she has not learned from yet. Closed bars only. */
export function learnFromCandles(state: LearnerState, asset: string, candles: Candle[], menu = STRATEGY_MENU): number {
  const last = candles.at(-1);
  if (!last || last.t <= (state.lastBar[asset] ?? 0)) return 0;
  let added = 0;
  for (const strategy of menu) {
    const key = `${asset}|${strategy.version}`;
    const from = state.flatSince[key];
    const index = from == null ? 0 : candles.findIndex((bar) => bar.t >= from);
    if (index < 0) continue;
    const tradeFrom = Math.max(index, warmupBars(strategy));
    if (tradeFrom >= candles.length - 1) continue;
    const stats = evaluateImprovedPaper(candles, strategy, {
      useConsensus: false,
      learnOnline: false,
      deskReplay: "guard",
      tradeFrom,
      featuresAt: (i) => computeMarketFeatures(candles.slice(Math.max(0, i - FEATURE_LOOKBACK), i), strategy),
    });
    // A trade cut off by the end of the data is still open. It is not a result.
    const closed = stats.trades.filter((trade) => trade.exitReason !== "end");
    for (const trade of closed) {
      state.trades.push({
        asset,
        version: strategy.version,
        entryT: candles[trade.entryIndex]!.t,
        exitT: candles[trade.exitIndex]!.t,
        netPct: trade.pnlPct,
      });
      added += 1;
    }
    const final = closed.at(-1);
    if (final) state.flatSince[key] = candles[final.exitIndex]!.t + ((strategy.cooldownBars ?? 0) + 1) * HOUR;
    else if (from == null) state.flatSince[key] = candles[tradeFrom]!.t;
  }
  state.lastBar[asset] = last.t;
  return added;
}

export type Evidence = { version: string; trades: number; weeks: number; winRate: number; meanNetPct: number; lowerPct: number; upperPct: number };

/** Coins move together, so a week counts as one observation, not every trade in it. */
export function evidenceFor(trades: readonly ShadowTrade[], version: string, nowSec: number): Evidence {
  const rows = trades.filter((t) => t.version === version && t.exitT <= nowSec && t.exitT > nowSec - EVIDENCE_WEEKS * WEEK);
  const byWeek = new Map<number, number[]>();
  for (const row of rows) {
    const week = Math.floor(row.exitT / WEEK);
    byWeek.set(week, [...(byWeek.get(week) ?? []), row.netPct]);
  }
  const weekly = [...byWeek.values()].map((list) => list.reduce((a, b) => a + b, 0) / list.length);
  const mean = weekly.length ? weekly.reduce((a, b) => a + b, 0) / weekly.length : 0;
  const variance = weekly.length > 1 ? weekly.reduce((a, b) => a + (b - mean) ** 2, 0) / (weekly.length - 1) : Infinity;
  const margin = Z * Math.sqrt(variance / Math.max(1, weekly.length));
  return {
    version,
    trades: rows.length,
    weeks: weekly.length,
    winRate: rows.length ? rows.filter((r) => r.netPct > 0).length / rows.length : 0,
    meanNetPct: mean,
    lowerPct: mean - margin,
    upperPct: mean + margin,
  };
}

export function decidePolicy(trades: readonly ShadowTrade[], nowSec: number, menu = STRATEGY_MENU): Policy {
  const ranked = menu
    .map((strategy) => evidenceFor(trades, strategy.version, nowSec))
    .filter((e) => e.trades >= MIN_TRADES && e.weeks >= MIN_WEEKS && e.lowerPct > 0)
    .sort((a, b) => b.lowerPct - a.lowerPct);
  const best = ranked[0];
  if (!best) return { ...STAND_ASIDE, decidedAt: nowSec };
  const assets = [...new Set(trades.map((t) => t.asset))].filter((asset) => {
    const own = trades.filter((t) => t.asset === asset && t.version === best.version && t.exitT <= nowSec && t.exitT > nowSec - EVIDENCE_WEEKS * WEEK);
    return own.length >= MIN_ASSET_TRADES && own.reduce((sum, t) => sum + t.netPct, 0) > 0;
  });
  if (!assets.length) return { ...STAND_ASIDE, decidedAt: nowSec };
  return {
    version: best.version,
    assets,
    reason: `${best.version}: ${best.trades} shadow trades over ${best.weeks} weeks, mean ${best.meanNetPct.toFixed(2)}% after fees, low estimate ${best.lowerPct.toFixed(2)}%.`,
    decidedAt: nowSec,
  };
}

/** Re-decide from current evidence and keep a record of every change. */
export function updatePolicy(state: LearnerState, nowSec: number): boolean {
  const next = decidePolicy(state.trades, nowSec);
  const changed = next.version !== state.policy.version || next.assets.join() !== state.policy.assets.join();
  if (changed) state.revisions = [...state.revisions, next].slice(-100);
  state.policy = next;
  state.trades = state.trades.filter((t) => t.exitT > nowSec - (EVIDENCE_WEEKS + 1) * WEEK);
  return changed;
}

/** The rule set the desk may enter this asset with, or null to stand aside. */
export function activeStrategy(state: LearnerState, asset: string): AssetStrategy | null {
  if (!state.policy.version || !state.policy.assets.includes(asset)) return null;
  return STRATEGY_MENU.find((s) => s.version === state.policy.version) ?? null;
}

let current: LearnerState = emptyLearnerState();
export function adaptiveLearnerState(): LearnerState {
  return current;
}
export function setAdaptiveLearnerState(next: LearnerState): void {
  current = next;
}
