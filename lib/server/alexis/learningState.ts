/**
 * Saves what Alexis has learned so a restart does not erase it. Paper only.
 * Used by the long-lived paper worker. Nothing here runs unless a caller passes a directory.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { listPaperPositions, restorePaperPositions, type PaperPosition } from "./division/paperPositions.js";
import { listPaperExitLedger, restorePaperExitLedger, type PaperExitRecord } from "./paperDeskLoop.js";
import {
  adaptiveLearnerState, learnFromCandles, setAdaptiveLearnerState, SHADOW_PRODUCTS, updatePolicy, type LearnerState,
} from "./performance/adaptiveLearner.js";
import { guardExitTimes, noteGuardExit } from "./performance/riskGuard.js";
import type { Candle } from "./performance/strategies.js";
import { exportTeamLearning, importTeamLearning, type TeamLearningState } from "./teamLearningStore.js";

type Saved = {
  schema: 1;
  savedAt: string;
  learner: LearnerState;
  team: TeamLearningState;
  positions: PaperPosition[];
  exits: PaperExitRecord[];
  guardExits: Record<string, number>;
};

const HOUR = 3600;
const KEEP_BARS = 2600;
const PAGE = 280;

/** Write to a temporary file and rename, so a crash cannot leave half a file. */
function writeJson(path: string, value: unknown): void {
  writeFileSync(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

export function saveAlexisLearning(dir: string): void {
  mkdirSync(join(dir, "candles"), { recursive: true });
  const saved: Saved = {
    schema: 1,
    savedAt: new Date().toISOString(),
    learner: adaptiveLearnerState(),
    team: exportTeamLearning(),
    positions: listPaperPositions(),
    exits: [...listPaperExitLedger()],
    guardExits: guardExitTimes(),
  };
  writeJson(join(dir, "learning-state.json"), saved);
}

/** False when there is nothing saved. A damaged file throws, so learning is never silently restarted from zero. */
export function restoreAlexisLearning(dir: string): boolean {
  const path = join(dir, "learning-state.json");
  if (!existsSync(path)) return false;
  const saved = JSON.parse(readFileSync(path, "utf8")) as Saved;
  if (saved.schema !== 1 || saved.learner?.schema !== 1) throw new Error("Unknown Alexis learning-state version.");
  setAdaptiveLearnerState(saved.learner);
  importTeamLearning(saved.team);
  restorePaperPositions(saved.positions);
  restorePaperExitLedger(saved.exits);
  for (const [asset, at] of Object.entries(saved.guardExits)) noteGuardExit(asset, at);
  return true;
}

export async function fetchClosedCandles(product: string, fromSec: number, nowSec: number, fetchImpl: typeof fetch = fetch): Promise<Candle[]> {
  const currentHour = Math.floor(nowSec / HOUR) * HOUR;
  const byT = new Map<number, Candle>();
  for (let start = fromSec; start < currentHour; start += PAGE * HOUR) {
    const end = Math.min(currentHour, start + PAGE * HOUR);
    const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${HOUR}&start=${new Date(start * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`;
    const res = await fetchImpl(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`${product} candles returned ${res.status}`);
    for (const row of (await res.json()) as number[][]) {
      const [t, l, h, o, c, v] = row.map(Number) as [number, number, number, number, number, number];
      if (t < currentHour && [t, l, h, o, c, v].every(Number.isFinite)) byT.set(t, { t, o, h, l, c, v });
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return [...byT.values()].sort((a, b) => a.t - b.t);
}

export type LearnReport = { newTrades: number; bars: number; failed: string[]; policyChanged: boolean };

/** Study every closed hour since the last run, including hours missed while the machine was off. */
export async function learnMissedHours(dir: string, nowSec = Math.floor(Date.now() / 1000), fetchImpl: typeof fetch = fetch): Promise<LearnReport> {
  const candleDir = join(dir, "candles");
  mkdirSync(candleDir, { recursive: true });
  const state = adaptiveLearnerState();
  const report: LearnReport = { newTrades: 0, bars: 0, failed: [], policyChanged: false };
  for (const [asset, product] of Object.entries(SHADOW_PRODUCTS)) {
    const path = join(candleDir, `${asset}.json`);
    const stored = existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Candle[]) : [];
    const from = stored.length ? stored.at(-1)!.t + HOUR : nowSec - KEEP_BARS * HOUR;
    if (from + HOUR > nowSec) continue;
    try {
      const fresh = (await fetchClosedCandles(product, from, nowSec, fetchImpl)).filter((bar) => bar.t >= from);
      if (!fresh.length) continue;
      const all = [...stored, ...fresh].slice(-Math.max(KEEP_BARS, fresh.length));
      report.newTrades += learnFromCandles(state, asset, all);
      report.bars += fresh.length;
      writeJson(path, all);
    } catch (error) {
      report.failed.push(`${asset}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  report.policyChanged = updatePolicy(state, nowSec);
  return report;
}
