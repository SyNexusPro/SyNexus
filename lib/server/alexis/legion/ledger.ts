/**
 * Forward scorecard for the Legion's market analysts. Paper only.
 * A call is written down when its hour closes and judged only after its horizon has passed.
 * Influence is earned here and nowhere else. A trusted sell analyst can block an entry or close a position.
 * No analyst can open a trade, and none can weaken a veto or a limit.
 */
import { ANALYSTS, buildMarket, buildSeries, regimeAt, WARMUP } from "./analysts.js";
import { driftFor, HORIZON_OF, HORIZONS, ROUND_TRIP_COST_PCT, scoreCalls, standing, type Call, type Score, type Standing } from "./scoring.js";
import type { Candle } from "../performance/strategies.js";

type OpenCall = { asset: string; t: number; regime: Call["regime"]; drift: number };
export type LegionLedger = {
  schema: 1;
  startedAt: number;
  lastBar: Record<string, number>;
  open: Record<string, OpenCall[]>;
  closed: Record<string, Call[]>;
  quarantine: Record<string, { since: number; why: string; cleanHours: number }>;
  votes: Record<string, { t: number; buy: string[]; sell: string[] }>;
};

const HOUR = 3600;
const KEEP_CALLS = 3000;
/** Hours without a fault before a quarantined analyst may earn influence again. */
export const RETEST_HOURS = 24;

export function emptyLedger(nowSec: number): LegionLedger {
  return { schema: 1, startedAt: nowSec, lastBar: {}, open: {}, closed: {}, quarantine: {}, votes: {} };
}

let current: LegionLedger = emptyLedger(0);
export function legionLedger(): LegionLedger {
  return current;
}
export function setLegionLedger(next: LegionLedger): void {
  current = next;
}

/** Study closed bars newer than the last run. The first run starts at the newest bar: nothing older counts as forward. */
export function recordHour(ledger: LegionLedger, candles: Record<string, Candle[]>, nowSec: number, analysts = ANALYSTS): { opened: number; closed: number } {
  const all = Object.fromEntries(Object.entries(candles).filter(([, bars]) => bars.length > WARMUP).map(([a, bars]) => [a, buildSeries(bars)]));
  const market = buildMarket(all);
  const report = { opened: 0, closed: 0 };
  const faults: Record<string, string> = {};
  let newHours = 0;
  for (const [asset, s] of Object.entries(all)) {
    const last = s.t.length - 1;
    const at = new Map(s.t.map((t, i) => [t, i]));
    const drift = Object.fromEntries(HORIZONS.map((h) => [h, driftFor(s, h)]));
    const from = ledger.lastBar[asset] == null ? last : s.t.findIndex((t) => t > ledger.lastBar[asset]!);
    for (const a of analysts) {
      const h = HORIZON_OF[a.id] ?? 72;
      ledger.open[a.id] = (ledger.open[a.id] ?? []).filter((call) => {
        if (call.asset !== asset) return true;
        const i = at.get(call.t), entry = at.get(call.t + HOUR), exit = at.get(call.t + (h + 1) * HOUR);
        if (exit == null) return s.t[last]! <= call.t + (h + 1) * HOUR; // A missing bar cannot be judged, so the call is dropped.
        if (i == null || entry == null) return false;
        const move = (s.o[exit]! / s.o[entry]! - 1) * 100;
        const buy = a.side === "buy";
        (ledger.closed[a.id] ??= []).push({ asset, t: call.t, regime: call.regime, netPct: buy ? move - ROUND_TRIP_COST_PCT : -move, liftPct: buy ? move - call.drift : call.drift - move });
        ledger.closed[a.id] = ledger.closed[a.id]!.slice(-KEEP_CALLS);
        report.closed += 1;
        return false;
      });
    }
    if (from < 0) continue;
    newHours = Math.max(newHours, last - from + 1);
    for (let i = Math.max(WARMUP, from); i <= last; i += 1) {
      const votes = { t: s.t[i]!, buy: [] as string[], sell: [] as string[] };
      for (const a of analysts) {
        let said: boolean | null = null;
        try {
          said = a.signal(s, i, market);
          if (said !== null && typeof said !== "boolean") throw new Error("returned something other than yes, no or no data");
        } catch (error) {
          faults[a.id] = `${asset}: ${error instanceof Error ? error.message : String(error)}`.slice(0, 160);
          continue;
        }
        if (said !== true) continue;
        votes[a.side].push(a.id);
        const h = HORIZON_OF[a.id] ?? 72;
        const mine = (ledger.open[a.id] ??= []);
        const base = drift[h]![i]!;
        if (mine.some((c) => c.asset === asset) || !Number.isFinite(base)) continue;
        mine.push({ asset, t: s.t[i]!, regime: regimeAt(s, i), drift: base });
        report.opened += 1;
      }
      ledger.votes[asset] = votes;
    }
    ledger.lastBar[asset] = s.t[last]!;
  }
  for (const a of analysts) {
    const held = ledger.quarantine[a.id];
    if (faults[a.id]) ledger.quarantine[a.id] = { since: held?.since ?? nowSec, why: faults[a.id]!, cleanHours: 0 };
    else if (held && (held.cleanHours += newHours) >= RETEST_HOURS) delete ledger.quarantine[a.id];
  }
  return report;
}

export type LeaderboardRow = {
  id: string; name: string; division: string; side: "buy" | "sell"; reads: string; status: Standing; influence: number; why: string;
  score: Score; openCalls: number;
  /** Buy calls that would have paid after fees, and ones that would have lost. The desk may not have acted on either. */
  paidCalls: number; losingCalls: number;
};

export function leaderboard(ledger: LegionLedger = current): LeaderboardRow[] {
  return ANALYSTS.map((a) => {
    const calls = ledger.closed[a.id] ?? [];
    const score = scoreCalls(calls, HORIZON_OF[a.id] ?? 72);
    const held = ledger.quarantine[a.id];
    const verdict = held
      ? { status: "quarantined" as const, influence: 0, why: `${held.why} (${held.cleanHours}/${RETEST_HOURS} clean hours)` }
      : standing(a.side, score, { errors: 0, checks: 0, fireRate: 0.5 });
    const paid = calls.filter((c) => c.netPct > 0).length;
    return { id: a.id, name: a.name, division: a.division, side: a.side, reads: a.reads, ...verdict, score, openCalls: ledger.open[a.id]?.length ?? 0, paidCalls: paid, losingCalls: calls.length - paid };
  }).sort((x, y) => y.influence - x.influence || (y.score.tStat ?? -99) - (x.score.tStat ?? -99));
}

/** What the desk may use right now. Votes older than three hours are ignored. */
export function analystAdvice(asset: string, nowSec = Math.floor(Date.now() / 1000), ledger: LegionLedger = current): { votes?: { buy: string[]; sell: string[] }; exitReasons: string[] } {
  const v = ledger.votes[asset];
  if (!v || nowSec - v.t > 3 * HOUR) return { exitReasons: [] };
  const trusted = v.sell.length ? leaderboard(ledger).filter((r) => r.status === "trusted" && r.side === "sell" && v.sell.includes(r.id)) : [];
  return { votes: { buy: v.buy, sell: v.sell }, exitReasons: trusted.map((r) => `${r.name} analyst says leave: ${r.reads} (${r.why}).`) };
}

export type TradeReview = { asset: string; entryAt: string; exitAt: string; netPct: number | null; betterEntryPct: number; betterExitPct: number; right: string[]; wrong: string[]; testNext: string };

/** Looks back at a finished paper trade once 24 more hours have closed. Uses later prices, so it never feeds a decision. */
export function reviewTrade(trade: { asset: string | null; openedAt?: string; at: string; entryPriceUsd: number | null; exitPriceUsd: number | null; netPnlPct: number | null; analysts?: { right: string[]; wrong: string[] } }, bars: readonly Candle[]): TradeReview | null {
  if (!trade.asset || !trade.openedAt || !trade.entryPriceUsd || !trade.exitPriceUsd) return null;
  const enter = Date.parse(trade.openedAt) / 1000, leave = Date.parse(trade.at) / 1000;
  const window = (from: number) => bars.filter((b) => b.t >= from && b.t < from + 24 * HOUR);
  const afterEntry = window(enter), afterExit = window(leave);
  if (!bars.length || bars.at(-1)!.t < leave + 24 * HOUR || !afterEntry.length || !afterExit.length) return null;
  const betterEntryPct = Math.max(0, (1 - Math.min(...afterEntry.map((b) => b.l)) / trade.entryPriceUsd) * 100);
  const betterExitPct = Math.max(0, (Math.max(...afterExit.map((b) => b.h)) / trade.exitPriceUsd - 1) * 100);
  return {
    asset: trade.asset, entryAt: trade.openedAt, exitAt: trade.at, netPct: trade.netPnlPct, betterEntryPct, betterExitPct,
    right: trade.analysts?.right ?? [], wrong: trade.analysts?.wrong ?? [],
    testNext: betterEntryPct > betterExitPct ? "Shadow-test waiting for a pullback before entry." : "Shadow-test a later exit.",
  };
}
