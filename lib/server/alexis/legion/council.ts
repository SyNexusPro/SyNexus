/**
 * The Legion voting as one desk, replayed on closed candles. Research only.
 * Decisions use the closed bar i and fill at the next open. Fees and slippage are charged on every trade.
 */
import { ANALYSTS, regimeAt, WARMUP, type LegionRegime, type Market, type Series } from "./analysts.js";
import { ROUND_TRIP_COST_PCT } from "./scoring.js";

const BUYERS = ANALYSTS.map((a, k) => ({ a, k })).filter((x) => x.a.side === "buy");
const SELLERS = ANALYSTS.map((a, k) => ({ a, k })).filter((x) => x.a.side === "sell");

export type ExitPlan = { name: string; stopPct: number; sellVotes: number | null; maxHours: number; targetPct: number | null; trail: { armPct: number; retain: number } | null };
export type CouncilTrade = {
  asset: string; entryT: number; exitT: number; regime: LegionRegime; netPct: number; exitReason: string;
  /** Best and worst price reached while held, before costs. */
  bestPct: number; worstPct: number;
  /** How much cheaper the coin became in the next 24 hours, and how much higher in the 24 hours after the exit. Hindsight, for review only. */
  betterEntryPct: number; betterExitPct: number;
  buyVotes: string[]; sellVotes: string[]; right: string[]; wrong: string[];
};

/** One bitmask per bar: which analysts said yes. */
export function voteMatrix(s: Series, m: Market): Uint32Array {
  const out = new Uint32Array(s.t.length);
  for (let i = WARMUP; i < s.t.length; i += 1) {
    let mask = 0;
    for (let k = 0; k < ANALYSTS.length; k += 1) if (ANALYSTS[k]!.signal(s, i, m) === true) mask |= 1 << k;
    out[i] = mask >>> 0;
  }
  return out;
}

const count = (mask: number, group: typeof BUYERS) => group.reduce((n, x) => n + ((mask >>> x.k) & 1), 0);
const names = (mask: number, group: typeof BUYERS) => group.filter((x) => (mask >>> x.k) & 1).map((x) => x.a.id);

export function replayCouncil(asset: string, s: Series, votes: Uint32Array, minNet: number, plan: ExitPlan, fromT: number, toT: number): CouncilTrade[] {
  const trades: CouncilTrade[] = [];
  for (let i = WARMUP; i + 2 < s.t.length; i += 1) {
    if (s.t[i]! < fromT) continue;
    if (s.t[i]! >= toT) break;
    const mask = votes[i]!;
    if (count(mask, BUYERS) - count(mask, SELLERS) < minNet) continue;
    const entry = s.o[i + 1]!;
    let best = 0, worst = 0, exit = 0, reason = "", j = i + 1;
    for (; j < s.t.length - 1; j += 1) {
      const stop = entry * (1 - plan.stopPct / 100);
      // If a bar touches both the stop and the target, assume the stop came first. A gap fills at the open.
      if (s.l[j]! <= stop) { exit = Math.min(stop, s.o[j]!); reason = "stop"; worst = Math.min(worst, (exit / entry - 1) * 100); break; }
      if (plan.targetPct != null && s.h[j]! >= entry * (1 + plan.targetPct / 100)) { exit = entry * (1 + plan.targetPct / 100); reason = "target"; best = Math.max(best, plan.targetPct); break; }
      best = Math.max(best, (s.h[j]! / entry - 1) * 100);
      worst = Math.min(worst, (s.l[j]! / entry - 1) * 100);
      const now = (s.c[j]! / entry - 1) * 100;
      if (plan.trail && best >= plan.trail.armPct && now <= best * plan.trail.retain) reason = "trail";
      else if (plan.sellVotes != null && count(votes[j]!, SELLERS) >= plan.sellVotes) reason = "sell votes";
      else if (j - i >= plan.maxHours) reason = "time";
      if (reason) { j += 1; exit = s.o[j]!; break; }
    }
    // Still open at the end of the data or of the window: not a result.
    if (!exit || s.t[j]! >= toT) break;
    const netPct = (exit / entry - 1) * 100 - ROUND_TRIP_COST_PCT;
    const low24 = Math.min(...s.l.slice(i + 1, i + 25)), high24 = Math.max(...s.h.slice(j, j + 24));
    const buyVotes = names(mask, BUYERS), sellVotes = names(mask, SELLERS);
    trades.push({
      asset, entryT: s.t[i + 1]!, exitT: s.t[j]!, regime: regimeAt(s, i), netPct, exitReason: reason, bestPct: best, worstPct: worst,
      betterEntryPct: (1 - low24 / entry) * 100, betterExitPct: Math.max(0, (high24 / exit - 1) * 100),
      buyVotes, sellVotes, right: netPct > 0 ? buyVotes : sellVotes, wrong: netPct > 0 ? sellVotes : buyVotes,
    });
    i = j;
  }
  return trades;
}

export type CouncilStats = {
  trades: number; weeks: number; winRate: number | null; meanNetPct: number | null; tStat: number | null; profitFactor: number | null;
  avgWinPct: number | null; avgLossPct: number | null; bookReturnPct: number; maxDrawdownPct: number; costPct: number;
  entryEdgePct: number | null; exitCapture: number | null; worstTradePct: number | null;
};

/** Book result assumes 10% of the book per trade and five positions at most, so exposure never passes half. */
export function councilStats(input: readonly CouncilTrade[]): CouncilStats {
  const sorted = [...input].sort((a, b) => a.entryT - b.entryT);
  const open: CouncilTrade[] = [];
  const taken: CouncilTrade[] = [];
  for (const t of sorted) {
    for (let k = open.length - 1; k >= 0; k -= 1) if (open[k]!.exitT <= t.entryT) open.splice(k, 1);
    if (open.length >= 5) continue;
    open.push(t);
    taken.push(t);
  }
  if (!taken.length) return { trades: 0, weeks: 0, winRate: null, meanNetPct: null, tStat: null, profitFactor: null, avgWinPct: null, avgLossPct: null, bookReturnPct: 0, maxDrawdownPct: 0, costPct: 0, entryEdgePct: null, exitCapture: null, worstTradePct: null };
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const wins = taken.filter((t) => t.netPct > 0), losses = taken.filter((t) => t.netPct <= 0);
  const byWeek = new Map<number, number[]>();
  for (const t of taken) { const w = Math.floor(t.entryT / 604_800); byWeek.set(w, [...(byWeek.get(w) ?? []), t.netPct]); }
  const weekly = [...byWeek.values()].map((x) => avg(x)!);
  const mean = avg(weekly)!;
  const sd = Math.sqrt(weekly.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, weekly.length - 1));
  let book = 1, peak = 1, dd = 0;
  for (const t of [...taken].sort((a, b) => a.exitT - b.exitT)) { book *= 1 + 0.1 * t.netPct / 100; peak = Math.max(peak, book); dd = Math.max(dd, 1 - book / peak); }
  const lossSum = -losses.reduce((a, t) => a + t.netPct, 0);
  return {
    trades: taken.length, weeks: weekly.length, winRate: wins.length / taken.length, meanNetPct: avg(taken.map((t) => t.netPct)),
    tStat: weekly.length > 2 && sd > 0 ? mean / (sd / Math.sqrt(weekly.length)) : null,
    profitFactor: lossSum > 0 ? wins.reduce((a, t) => a + t.netPct, 0) / lossSum : null,
    avgWinPct: avg(wins.map((t) => t.netPct)), avgLossPct: avg(losses.map((t) => t.netPct)),
    bookReturnPct: (book - 1) * 100, maxDrawdownPct: dd * 100, costPct: taken.length * 0.1 * ROUND_TRIP_COST_PCT,
    entryEdgePct: avg(taken.map((t) => t.bestPct + t.worstPct)), exitCapture: taken.reduce((a, t) => a + t.netPct + ROUND_TRIP_COST_PCT, 0) / Math.max(1e-9, taken.reduce((a, t) => a + t.bestPct, 0)),
    worstTradePct: Math.min(...taken.map((t) => t.netPct)),
  };
}
