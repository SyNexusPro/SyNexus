/**
 * Scores each analyst against what the market then did. Never rewards win rate alone.
 * One call per coin per horizon, so overlapping hours cannot be counted twice. Coins move together,
 * so every calendar week (or horizon, if longer) is one observation in the significance test.
 */
import { ANALYSTS, regimeAt, WARMUP, type Analyst, type LegionRegime, type Market, type Series } from "./analysts.js";

export const ROUND_TRIP_COST_PCT = 0.7;
export const HORIZONS = [24, 72, 168] as const;
export type Horizon = (typeof HORIZONS)[number];

/** netPct is after fees for a buy call. liftPct compares the call with simply holding that coin over the same period. */
export type Call = { asset: string; t: number; regime: LegionRegime; netPct: number; liftPct: number };

export type Score = {
  calls: number; weeks: number; hitRate: number | null; meanNetPct: number | null; profitFactor: number | null;
  liftPct: number | null; liftLow: number | null; tStat: number | null; worstRunPct: number | null;
};

/** 95% confidence after allowing for 25 analysts tried at 3 horizons each. */
export const TRUST_T = 3.2;

const HOUR = 3600;
const WEEK = 168 * HOUR;

/** Average forward move of the coin over the trailing window that had fully finished before each bar. */
function priorDrift(s: Series, horizon: number): number[] {
  const out = new Array<number>(s.t.length).fill(NaN);
  const n = 4320;
  let sum = 0, count = 0;
  const fwd = (i: number) => (s.o[i + 1 + horizon]! / s.o[i + 1]! - 1) * 100;
  for (let i = 0; i < s.t.length; i += 1) {
    const done = i - 1 - horizon;
    if (done >= 0) { sum += fwd(done); count += 1; }
    if (done - n >= 0) { sum -= fwd(done - n); count -= 1; }
    if (count >= 720) out[i] = sum / count;
  }
  return out;
}

export function collectCalls(analyst: Analyst, asset: string, s: Series, m: Market, horizon: Horizon, drift = priorDrift(s, horizon)): Call[] {
  const calls: Call[] = [];
  for (let i = WARMUP; i + 1 + horizon < s.t.length; i += 1) {
    if (analyst.signal(s, i, m) !== true || !Number.isFinite(drift[i]!)) continue;
    // A data gap would turn "24 hours later" into something else.
    if (s.t[i + 1 + horizon]! - s.t[i]! !== (horizon + 1) * HOUR) continue;
    const move = (s.o[i + 1 + horizon]! / s.o[i + 1]! - 1) * 100;
    calls.push(analyst.side === "buy"
      ? { asset, t: s.t[i]!, regime: regimeAt(s, i), netPct: move - ROUND_TRIP_COST_PCT, liftPct: move - drift[i]! }
      : { asset, t: s.t[i]!, regime: regimeAt(s, i), netPct: -move, liftPct: drift[i]! - move });
    i += horizon - 1;
  }
  return calls;
}

export function driftFor(s: Series, horizon: Horizon): number[] {
  return priorDrift(s, horizon);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

export function scoreCalls(calls: readonly Call[], horizon: Horizon): Score {
  if (!calls.length) return { calls: 0, weeks: 0, hitRate: null, meanNetPct: null, profitFactor: null, liftPct: null, liftLow: null, tStat: null, worstRunPct: null };
  const bucket = Math.max(WEEK, horizon * HOUR);
  const byWeek = new Map<number, Call[]>();
  for (const call of calls) {
    const key = Math.floor(call.t / bucket);
    byWeek.set(key, [...(byWeek.get(key) ?? []), call]);
  }
  const weekly = [...byWeek.entries()].sort((a, b) => a[0] - b[0]);
  const lifts = weekly.map(([, rows]) => mean(rows.map((r) => r.liftPct)));
  const lift = mean(lifts);
  const se = lifts.length > 1 ? Math.sqrt(lifts.reduce((a, x) => a + (x - lift) ** 2, 0) / (lifts.length - 1) / lifts.length) : Infinity;
  const gains = calls.filter((c) => c.netPct > 0).reduce((a, c) => a + c.netPct, 0);
  const losses = -calls.filter((c) => c.netPct <= 0).reduce((a, c) => a + c.netPct, 0);
  let equity = 0, peak = 0, worst = 0;
  for (const [, rows] of weekly) {
    equity += mean(rows.map((r) => r.netPct));
    peak = Math.max(peak, equity);
    worst = Math.max(worst, peak - equity);
  }
  return {
    calls: calls.length, weeks: weekly.length, hitRate: calls.filter((c) => c.netPct > 0).length / calls.length,
    meanNetPct: mean(calls.map((c) => c.netPct)), profitFactor: losses > 0 ? gains / losses : null,
    liftPct: lift, liftLow: lift - TRUST_T * se, tStat: se > 0 && Number.isFinite(se) ? lift / se : null, worstRunPct: worst,
  };
}

export type Standing = "trusted" | "probation" | "reduced" | "quarantined";

/** Influence on a decision, 0 to 1. Only significant evidence raises it above zero. */
export function standing(side: Analyst["side"], score: Score, health: { errors: number; checks: number; fireRate: number }): { status: Standing; influence: number; why: string } {
  if (health.errors > 0) return { status: "quarantined", influence: 0, why: `${health.errors} errors in ${health.checks} checks` };
  if (health.checks > 1000 && (health.fireRate === 0 || health.fireRate > 0.95)) return { status: "quarantined", influence: 0, why: "always gives the same answer" };
  if (score.calls < 60 || score.weeks < 26 || score.tStat == null) return { status: "probation", influence: 0, why: "not enough independent evidence" };
  if (score.tStat >= TRUST_T && (side === "sell" || score.meanNetPct! > 0)) return { status: "trusted", influence: Math.min(1, score.tStat / 5), why: `lift ${score.liftPct!.toFixed(2)}%, t=${score.tStat.toFixed(1)}` };
  if (score.tStat <= -2) return { status: "reduced", influence: 0, why: `worse than holding, t=${score.tStat.toFixed(1)}` };
  return { status: "probation", influence: 0, why: `no proven edge, t=${score.tStat.toFixed(1)}` };
}

export function healthCheck(analyst: Analyst, all: Record<string, Series>, m: Market): { errors: number; checks: number; fireRate: number; abstainRate: number } {
  let errors = 0, checks = 0, fired = 0, abstained = 0;
  for (const s of Object.values(all)) {
    for (let i = WARMUP; i < s.t.length; i += 1) {
      checks += 1;
      try {
        const out = analyst.signal(s, i, m);
        if (out === true) fired += 1;
        else if (out === null) abstained += 1;
        else if (out !== false) errors += 1;
      } catch { errors += 1; }
    }
  }
  return { errors, checks, fireRate: checks ? fired / checks : 0, abstainRate: checks ? abstained / checks : 0 };
}

/** Chosen on 2022-2024 candles by scripts/alexis-risk-opt/legion-study.ts. Fixed, so forward results cannot pick their own ruler. */
export const HORIZON_OF: Readonly<Record<string, Horizon>> = {
  B01: 72, B02: 168, B03: 168, B04: 24, B05: 24, B06: 72, B07: 24, B08: 168, B09: 72, B10: 24, B11: 168, B12: 168, B13: 72, B14: 24, B15: 168, S01: 168, S02: 168, S03: 168, S04: 72, S05: 168, S06: 24, S07: 168, S08: 72, S09: 168, S10: 168,
};

export { ANALYSTS };
