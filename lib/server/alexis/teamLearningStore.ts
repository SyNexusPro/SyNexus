/**
 * Shared Myrmidon paper-learning store for Alexis's team.
 * Updated only from closed paper fills / skips. Never raises risk. Never live.
 */
import {
  createEmptyLesson,
  learnFromClosedTrade,
  type AlexisLesson,
} from "./performance/journalLearner.js";
import type { SpecialistVote } from "./performance/specialistConsensus.js";

export type TeamLearningEvent = {
  at: string;
  userId: string;
  mint: string;
  win: boolean | null;
  source: "paper_fill" | "skip" | "veto" | "protect_exit" | "cycle";
  note: string;
  /** Realized paper PnL fraction of position size (e.g. 0.25 = +25%). */
  pnlPct?: number | null;
};

const MAX_EVENTS = 200;
/** Owner paper goal: at least +25% of book realized in a UTC day (measured, never invented). */
export const ALEXIS_PAPER_DAILY_PROFIT_TARGET = 0.25;

let lesson: AlexisLesson = createEmptyLesson();
const events: TeamLearningEvent[] = [];
let cycles = 0;
let lastCycleAt: string | null = null;
/** Sum of (pnlPct * amountWeight) approximated as sum of pnlPct on closed exits — desk converts to book %. */
let dayKey = "";
let dayRealizedPnlPctSum = 0;
let dayClosedCount = 0;
let dayNotionalSol = 0;
let dayPnlSol = 0;

function utcDayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

function rollDayIfNeeded(at = new Date()): void {
  const key = utcDayKey(at);
  if (key === dayKey) return;
  dayKey = key;
  dayRealizedPnlPctSum = 0;
  dayClosedCount = 0;
  dayNotionalSol = 0;
  dayPnlSol = 0;
}

export function resetTeamLearningForTests(): void {
  lesson = createEmptyLesson();
  events.length = 0;
  cycles = 0;
  lastCycleAt = null;
  dayKey = "";
  dayRealizedPnlPctSum = 0;
  dayClosedCount = 0;
  dayNotionalSol = 0;
  dayPnlSol = 0;
}

export type TeamLearningState = {
  lesson: AlexisLesson;
  events: TeamLearningEvent[];
  cycles: number;
  lastCycleAt: string | null;
  day: { key: string; pnlPctSum: number; closed: number; notionalSol: number; pnlSol: number };
};

export function exportTeamLearning(): TeamLearningState {
  return {
    lesson, events: [...events], cycles, lastCycleAt,
    day: { key: dayKey, pnlPctSum: dayRealizedPnlPctSum, closed: dayClosedCount, notionalSol: dayNotionalSol, pnlSol: dayPnlSol },
  };
}

export function importTeamLearning(state: TeamLearningState): void {
  lesson = { ...state.lesson, mode: "paper", liveTrading: false };
  events.splice(0, events.length, ...state.events.slice(0, MAX_EVENTS));
  cycles = state.cycles;
  lastCycleAt = state.lastCycleAt;
  dayKey = state.day.key;
  dayRealizedPnlPctSum = state.day.pnlPctSum;
  dayClosedCount = state.day.closed;
  dayNotionalSol = state.day.notionalSol;
  dayPnlSol = state.day.pnlSol;
}

export function getTeamLesson(): AlexisLesson {
  return lesson;
}

export function teamLearningSnapshot() {
  rollDayIfNeeded();
  const closedWins = Object.values(lesson.regimeStats).reduce((n, s) => n + (s.wins || 0), 0);
  const closedTotal = Object.values(lesson.regimeStats).reduce((n, s) => n + (s.total || 0), 0);
  const winRate = closedTotal > 0 ? closedWins / closedTotal : null;
  const dailyBookPnlPct = dayNotionalSol > 0 ? dayPnlSol / dayNotionalSol : null;
  return {
    samples: lesson.samples,
    closedWins,
    closedTotal,
    winRate,
    targetWinRate: 0.72,
    dailyProfitTarget: ALEXIS_PAPER_DAILY_PROFIT_TARGET,
    dailyBookPnlPct,
    dailyClosedCount: dayClosedCount,
    dailyPnlSol: dayPnlSol,
    dailyNotionalSol: dayNotionalSol,
    dayKey,
    behindDailyProfitTarget:
      dailyBookPnlPct == null ? true : dailyBookPnlPct < ALEXIS_PAPER_DAILY_PROFIT_TARGET,
    blockedRegimes: [...lesson.blockedRegimes],
    preferredRegimes: [...lesson.preferredRegimes],
    specialistAccuracy: { ...lesson.specialistAccuracy },
    cycles,
    lastCycleAt,
    recent: events.slice(0, 12),
    liveTrading: false as const,
    simulationOnly: true as const,
    note: "Team learning is paper-only and cannot raise customer risk limits. Win rate and daily PnL are measured from closed outcomes only — never invented.",
  };
}

export function recordTeamCycle(at = new Date().toISOString()): void {
  cycles += 1;
  lastCycleAt = at;
}

export function applyTeamPaperOutcome(input: {
  userId: string;
  mint: string;
  win: boolean | null;
  regime?: string;
  votes?: SpecialistVote[] | null;
  source: TeamLearningEvent["source"];
  note: string;
  /** Position mark change as fraction (0.25 = +25%). */
  pnlPct?: number | null;
  /** SOL notional of the closed paper position. */
  amountSol?: number | null;
}): AlexisLesson {
  rollDayIfNeeded();
  if (input.win != null) {
    lesson = learnFromClosedTrade(lesson, {
      regime: input.regime || "sideways",
      win: input.win,
      votes: input.votes,
    });
  }
  if (
    input.source === "protect_exit" &&
    input.pnlPct != null &&
    Number.isFinite(input.pnlPct) &&
    input.amountSol != null &&
    input.amountSol > 0
  ) {
    dayClosedCount += 1;
    dayRealizedPnlPctSum += input.pnlPct;
    dayNotionalSol += input.amountSol;
    dayPnlSol += input.amountSol * input.pnlPct;
  }
  events.unshift({
    at: new Date().toISOString(),
    userId: input.userId,
    mint: input.mint,
    win: input.win,
    source: input.source,
    note: input.note.slice(0, 400),
    pnlPct: input.pnlPct ?? null,
  });
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
  return lesson;
}
