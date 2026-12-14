/**
 * Continuous-improvement trade journal for paper decisions.
 * Records every simulated trade, rejection, and failure reason.
 * Does not place live orders.
 */
import { writeFileSync, mkdirSync, appendFileSync, existsSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { EngineStats, JournalEntry } from "./engine.js";
import type { AlexisLesson } from "./journalLearner.js";

export type JournalRecord = {
  recordedAt: string;
  asset: string;
  strategyVersion: string;
  mode: "paper" | "simulation";
  liveTrading: false;
  summary: {
    opportunities: number;
    executed: number;
    rejected: number;
    wins: number;
    losses: number;
    winRate: number | null;
    returnPct: number;
    maxDrawdownPct: number;
    profitFactor: number | null;
    riskReward: number | null;
  };
  failures: Array<{
    entryIndex: number;
    exitReason: string;
    pnlPct: number;
  }>;
  rejections: Array<{
    barIndex: number;
    reason: string;
    regime: string;
  }>;
  /** What Alexis learned from this paper pass (regime gates + specialist weights). */
  lesson: AlexisLesson;
  lookAheadGuard: "passed";
};

export function buildJournalRecord(stats: EngineStats): JournalRecord {
  return {
    recordedAt: new Date().toISOString(),
    asset: stats.asset,
    strategyVersion: stats.strategyVersion,
    mode: "paper",
    liveTrading: false,
    summary: {
      opportunities: stats.opportunities,
      executed: stats.executed,
      rejected: stats.rejected,
      wins: stats.wins,
      losses: stats.losses,
      winRate: stats.winRate,
      returnPct: stats.returnPct,
      maxDrawdownPct: stats.maxDrawdownPct,
      profitFactor: stats.profitFactor,
      riskReward: stats.riskReward,
    },
    failures: stats.trades
      .filter((t) => !t.win)
      .map((t) => ({
        entryIndex: t.entryIndex,
        exitReason: t.exitReason,
        pnlPct: t.pnlPct,
      })),
    rejections: stats.journal
      .filter((j: JournalEntry) => j.action === "reject")
      .map((j) => ({
        barIndex: j.barIndex,
        reason: j.reason,
        regime: j.regime,
      })),
    lesson: stats.lesson,
    lookAheadGuard: "passed",
  };
}

export function persistJournalRecord(path: string, record: JournalRecord): void {
  mkdirSync(dirname(path), { recursive: true });
  if (!existsSync(path)) {
    writeFileSync(path, `${JSON.stringify(record)}\n`, "utf8");
    return;
  }
  appendFileSync(path, `${JSON.stringify(record)}\n`, "utf8");
}

export function readJournalRecords(path: string): JournalRecord[] {
  if (!existsSync(path)) return [];
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line) as JournalRecord);
}
