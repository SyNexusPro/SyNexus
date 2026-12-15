/**
 * Alexis paper journal learner — teaches specialist weights and regime gates
 * from closed paper trades only. No live trading. No look-ahead: lessons use
 * outcomes already realized before the next entry decision.
 */
import type { EngineStats, JournalEntry } from "./engine.js";
import type { SpecialistRole, SpecialistVote } from "./specialistConsensus.js";

export type RegimeStat = {
  wins: number;
  total: number;
  winRate: number | null;
};

export type AlexisLesson = {
  specialistAccuracy: Partial<Record<SpecialistRole, number>>;
  regimeStats: Record<string, RegimeStat>;
  blockedRegimes: string[];
  preferredRegimes: string[];
  samples: number;
  mode: "paper";
  liveTrading: false;
};

const DEFAULT_ACC: Record<SpecialistRole, number> = {
  technical: 0.55,
  sentiment: 0.5,
  whale: 0.5,
  security: 0.9,
  liquidity: 0.7,
  risk: 0.75,
  validation: 0.6,
};

const MIN_REGIME_SAMPLES = 8;
/** Only sideways/volatile/bearish may be learned-blocked; never hard-block bullish. */
const BLOCKABLE_REGIMES = new Set(["sideways", "volatile", "bearish"]);
/** Aim for a high paper hit-rate: block clearly weak regimes earlier; prefer ≥72%. */
const BLOCK_WIN_RATE = 40; // % — underperformance vs owner 72% paper target
const PREFER_WIN_RATE = 72;

export function createEmptyLesson(): AlexisLesson {
  return {
    specialistAccuracy: { ...DEFAULT_ACC },
    regimeStats: {},
    blockedRegimes: [],
    preferredRegimes: [],
    samples: 0,
    mode: "paper",
    liveTrading: false,
  };
}

function recomputeGates(lesson: AlexisLesson): void {
  const blocked: string[] = [];
  const preferred: string[] = [];
  for (const [regime, stat] of Object.entries(lesson.regimeStats)) {
    if (stat.total < MIN_REGIME_SAMPLES || stat.winRate == null) continue;
    if (BLOCKABLE_REGIMES.has(regime) && stat.winRate < BLOCK_WIN_RATE) blocked.push(regime);
    if (stat.winRate >= PREFER_WIN_RATE) preferred.push(regime);
  }
  lesson.blockedRegimes = blocked;
  lesson.preferredRegimes = preferred;
}

/**
 * Update lesson after one closed paper trade using only that trade's entry context.
 */
export function learnFromClosedTrade(
  lesson: AlexisLesson,
  input: {
    regime: string;
    win: boolean;
    votes: SpecialistVote[] | null | undefined;
  },
): AlexisLesson {
  const next: AlexisLesson = {
    ...lesson,
    specialistAccuracy: { ...lesson.specialistAccuracy },
    regimeStats: { ...lesson.regimeStats },
    blockedRegimes: [...lesson.blockedRegimes],
    preferredRegimes: [...lesson.preferredRegimes],
  };

  const regime = input.regime || "sideways";
  const prior = next.regimeStats[regime] ?? { wins: 0, total: 0, winRate: null };
  const wins = prior.wins + (input.win ? 1 : 0);
  const total = prior.total + 1;
  next.regimeStats[regime] = {
    wins,
    total,
    winRate: Number(((wins / total) * 100).toFixed(2)),
  };
  next.samples += 1;

  if (input.votes?.length) {
    const counts: Partial<Record<SpecialistRole, { correct: number; total: number }>> = {};
    for (const vote of input.votes) {
      const row = counts[vote.role] ?? { correct: 0, total: 0 };
      row.total += 1;
      if ((vote.approve && input.win) || (!vote.approve && !input.win)) row.correct += 1;
      counts[vote.role] = row;
    }
    for (const role of Object.keys(counts) as SpecialistRole[]) {
      const row = counts[role]!;
      const priorAcc = next.specialistAccuracy[role] ?? DEFAULT_ACC[role];
      // Bayesian-ish blend: prior weight 4 samples, then observed.
      const priorN = 4;
      const blended = (priorAcc * priorN + row.correct / row.total * row.total) / (priorN + row.total);
      next.specialistAccuracy[role] = Number(Math.max(0.05, Math.min(0.95, blended)).toFixed(4));
    }
  }

  recomputeGates(next);
  return next;
}

/** Build a lesson from a completed engine pass (train fold → OOS). */
export function learnFromEngineStats(stats: EngineStats): AlexisLesson {
  let lesson = createEmptyLesson();
  for (const trade of stats.trades) {
    const entry = stats.journal.find((j: JournalEntry) => j.barIndex === trade.entryIndex && j.action === "enter");
    lesson = learnFromClosedTrade(lesson, {
      regime: entry?.regime ?? "sideways",
      win: trade.win,
      votes: entry?.consensus?.votes,
    });
  }
  return lesson;
}

export function shouldBlockRegime(lesson: AlexisLesson | null | undefined, regime: string): boolean {
  if (!lesson || lesson.samples < MIN_REGIME_SAMPLES) return false;
  if (regime === "bullish" || regime === "bull") return false;
  return lesson.blockedRegimes.includes(regime);
}

export function accuracyForVotes(
  lesson: AlexisLesson | null | undefined,
  override?: Partial<Record<SpecialistRole, number>>,
): Partial<Record<SpecialistRole, number>> {
  return {
    ...(lesson?.specialistAccuracy ?? DEFAULT_ACC),
    ...override,
  };
}
