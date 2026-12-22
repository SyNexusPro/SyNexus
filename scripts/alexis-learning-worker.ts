/**
 * Alexis's continuous learning worker. Paper only.
 *   npx tsx scripts/alexis-learning-worker.ts          run until stopped
 *   npx tsx scripts/alexis-learning-worker.ts --once   one catch-up and one desk cycle
 * Studies every closed hour, including hours missed while the Mac was off or asleep, and runs the
 * paper desk every two minutes. State lives in .alexis-intelligence/ (gitignored).
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listPaperPositions } from "../lib/server/alexis/division/paperPositions";
import { startSpotterMonitor, stopSpotterMonitor } from "../lib/server/alexis/division/spotterMonitor";
import { learnMissedHours, restoreAlexisLearning, saveAlexisLearning, type LearnReport } from "../lib/server/alexis/learningState";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../lib/server/alexis/liveLockdown";
import { listPaperExitLedger, runAlexisPaperDeskCycle } from "../lib/server/alexis/paperDeskLoop";
import { adaptiveLearnerState, evidenceFor, learnFromCandles, SHADOW_PRODUCTS, STRATEGY_MENU } from "../lib/server/alexis/performance/adaptiveLearner";
import type { Candle } from "../lib/server/alexis/performance/strategies";
import { controlAlexisSession, getOrCreateAlexisSession, updateAlexisSession } from "../lib/server/alexis/sessions";

if (!ALEXIS_LIVE_EXECUTION_HARD_OFF) throw new Error("Refusing to run: live hard-off must stay engaged.");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, ".alexis-intelligence");
const lock = join(dir, "worker.pid");
const seedDir = join(root, "docs/testing-reports/alexis-risk-opt-20261216/data");
const CYCLE_MS = 120_000;
const USER = "owner-paper-learning";
const once = process.argv.includes("--once");

const envFile = join(root, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile);
// Paper learning stays on this machine, out of customer storage.
for (const key of ["SUPABASE_DB_URL", "POSTGRES_URL", "DATABASE_URL"]) process.env[key] = "";
Object.assign(process.env, { ALEXIS_RISK_GUARD: "1", ALEXIS_ADAPTIVE: "1", ALEXIS_PAPER_NET_TRAIL: "", ALEXIS_PAPER_ENTRY_EVIDENCE: "" });

mkdirSync(join(dir, "candles"), { recursive: true });
if (existsSync(lock)) {
  const pid = Number(readFileSync(lock, "utf8"));
  let alive = false;
  try { process.kill(pid, 0); alive = pid > 0; } catch { /* stale lock */ }
  if (alive) throw new Error(`The learning worker is already running (pid ${pid}).`);
}
writeFileSync(lock, String(process.pid));

if (!restoreAlexisLearning(dir)) {
  // First start: learn from the recorded year before asking for newer hours.
  for (const asset of Object.keys(SHADOW_PRODUCTS)) {
    const path = join(seedDir, `${asset}.json`);
    if (!existsSync(path)) continue;
    const candles = JSON.parse(readFileSync(path, "utf8")) as Candle[];
    learnFromCandles(adaptiveLearnerState(), asset, candles);
    writeFileSync(join(dir, "candles", `${asset}.json`), JSON.stringify(candles));
  }
}

const bookSol = 18;
getOrCreateAlexisSession(USER, "owner", process.env);
updateAlexisSession(USER, {
  mode: "paper",
  risk: { budgetSol: bookSol, maxLossSol: bookSol * 0.15, stopLossPct: 8, takeProfitPct: 500, maxTradesPerDay: 20, maxOpenPositions: 3, copyWallets: [] },
  customerRules: {
    maxCapitalAllocationSol: bookSol, maxCapitalAllocationPct: 15, maxInvestmentPerTradeSol: bookSol * 0.08,
    dailyLossLimitSol: bookSol * 0.15, weeklyLossLimitSol: bookSol * 0.35, maxSimultaneousPositions: 3,
    minLiquidityUsd: 25_000, stopLossPct: 8, takeProfitPct: 500, requireManualApproval: false,
    copyTradingEnabled: false, copyWallets: [], emergencyStop: false, approvedPlatforms: ["jupiter", "simulate"],
  },
  setupStep: 7,
}, process.env, "owner");
controlAlexisSession(USER, "start", process.env, "owner");
startSpotterMonitor(process.env);

let learnedHour = 0;
let lastLearn: LearnReport | null = null;

async function tick() {
  const now = Math.floor(Date.now() / 1000);
  const hour = Math.floor(now / 3600);
  // Two minutes past the hour, so the last bar is final. A failed provider is retried next tick.
  if (hour !== learnedHour && now % 3600 >= 120 || !lastLearn) {
    lastLearn = await learnMissedHours(dir, now);
    if (!lastLearn.failed.length) learnedHour = hour;
    console.log(JSON.stringify({ at: new Date().toISOString(), learned: lastLearn, policy: adaptiveLearnerState().policy }));
  }
  const cycle = await runAlexisPaperDeskCycle(process.env);
  saveAlexisLearning(dir);
  const state = adaptiveLearnerState();
  const exits = listPaperExitLedger();
  writeFileSync(join(dir, "STATUS.json"), JSON.stringify({
    updatedAt: new Date().toISOString(),
    liveTrading: false,
    policy: state.policy,
    policyChanges: state.revisions.length,
    shadowEvidence: STRATEGY_MENU.map((s) => evidenceFor(state.trades, s.version, now)),
    shadowNote: "Shadow trades are study results on real candles. They are not paper fills, wins or profit.",
    latestCandle: Object.fromEntries(Object.entries(state.lastBar).map(([a, t]) => [a, new Date(t * 1000).toISOString()])),
    lastLearn,
    paper: {
      open: listPaperPositions().filter((p) => p.status === "open").length,
      closed: exits.length,
      wins: exits.filter((e) => e.win === true).length,
      cycleFills: cycle.paperFills,
    },
    deskNote: cycle.note.match(/Skips: [^|]*/)?.[0] ?? "",
  }, null, 1));
}

function stop(code = 0): never {
  stopSpotterMonitor();
  rmSync(lock, { force: true });
  process.exit(code);
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());

for (;;) {
  try {
    await tick();
  } catch (error) {
    console.error(new Date().toISOString(), error);
    if (once) stop(1);
  }
  if (once) stop();
  await new Promise((resolve) => setTimeout(resolve, CYCLE_MS));
}
