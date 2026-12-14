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
};

const MAX_EVENTS = 200;

let lesson: AlexisLesson = createEmptyLesson();
const events: TeamLearningEvent[] = [];
let cycles = 0;
let lastCycleAt: string | null = null;

export function resetTeamLearningForTests(): void {
  lesson = createEmptyLesson();
  events.length = 0;
  cycles = 0;
  lastCycleAt = null;
}

export function getTeamLesson(): AlexisLesson {
  return lesson;
}

export function teamLearningSnapshot() {
  return {
    samples: lesson.samples,
    blockedRegimes: [...lesson.blockedRegimes],
    preferredRegimes: [...lesson.preferredRegimes],
    specialistAccuracy: { ...lesson.specialistAccuracy },
    cycles,
    lastCycleAt,
    recent: events.slice(0, 12),
    liveTrading: false as const,
    simulationOnly: true as const,
    note: "Team learning is paper-only and cannot raise customer risk limits.",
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
}): AlexisLesson {
  if (input.win != null) {
    lesson = learnFromClosedTrade(lesson, {
      regime: input.regime || "sideways",
      win: input.win,
      votes: input.votes,
    });
  }
  events.unshift({
    at: new Date().toISOString(),
    userId: input.userId,
    mint: input.mint,
    win: input.win,
    source: input.source,
    note: input.note.slice(0, 400),
  });
  if (events.length > MAX_EVENTS) events.length = MAX_EVENTS;
  return lesson;
}
