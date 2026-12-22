/**
 * Alexis's continuous learning worker. Paper only.
 *   npx tsx scripts/alexis-learning-worker.ts          run until stopped
 *   npx tsx scripts/alexis-learning-worker.ts --once   one catch-up and one desk cycle
 * Studies every closed hour, including hours missed while the Mac was off or asleep, and runs the
 * paper desk every two minutes. State lives in .alexis-intelligence/ (gitignored).
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { listPaperPositions } from "../lib/server/alexis/division/paperPositions";
import { startSpotterMonitor, stopSpotterMonitor } from "../lib/server/alexis/division/spotterMonitor";
import { learnMissedHours, restoreAlexisLearning, saveAlexisLearning, type LearnReport } from "../lib/server/alexis/learningState";
import { executionTotals } from "../lib/server/alexis/execution/desk";
import { emptyLedger, leaderboard, legionLedger, recordHour, reviewTrade, setLegionLedger, type LegionLedger } from "../lib/server/alexis/legion/ledger";
import { recommendImprovements, copySignalSummary } from "../lib/server/alexis/legion/recommendations";
import { readHeartbeat } from "../lib/server/alexis/legion/heartbeat";
import { EXECUTION_TEAM } from "../lib/server/alexis/legion/drills";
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

const ledgerPath = join(dir, "legion-ledger.json");
setLegionLedger(existsSync(ledgerPath) ? (JSON.parse(readFileSync(ledgerPath, "utf8")) as LegionLedger) : emptyLedger(Math.floor(Date.now() / 1000)));
const storedCandles = () => Object.fromEntries(Object.keys(SHADOW_PRODUCTS).map((a) => join(dir, "candles", `${a}.json`)).filter(existsSync).map((p) => [p.split("/").at(-1)!.replace(".json", ""), JSON.parse(readFileSync(p, "utf8")) as Candle[]]));

/** Role drills and quote samples run in their own process, because drills reset desk state. */
function runScript(args: string[]): void {
  spawn(process.execPath, ["--import", "tsx", ...args], { cwd: root, stdio: "ignore", env: process.env }).on("error", (e) => console.error("side task:", e.message));
}
let drillDay = "";
let quoteHour = 0;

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
    recordHour(legionLedger(), storedCandles(), now);
    writeFileSync(`${ledgerPath}.tmp`, JSON.stringify(legionLedger()), { mode: 0o600 });
    renameSync(`${ledgerPath}.tmp`, ledgerPath);
    console.log(JSON.stringify({ at: new Date().toISOString(), learned: lastLearn, policy: adaptiveLearnerState().policy }));
  }
  if (!once && quoteHour !== hour) { quoteHour = hour; runScript(["scripts/alexis-risk-opt/sample-quotes.ts", "1"]); }
  const day = new Date().toISOString().slice(0, 10);
  if (!once && drillDay !== day) { drillDay = day; runScript(["scripts/alexis-legion-drills.ts", join(dir, "legion-roles.json")]); }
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
    execution: executionTotals(),
    executionTeam: EXECUTION_TEAM,
    heartbeat: readHeartbeat(join(dir, "STATUS.json"), now * 1000),
    copySignals: copySignalSummary(),
    recommendations: recommendImprovements({
      board: leaderboard(),
      rejectedForCost: executionTotals().rejected,
      failedOrders: executionTotals().failedOrders,
      winRateAfterFees: exits.length ? exits.filter((e) => e.win === true).length / exits.length : null,
    }),
    legion: {
      forwardSince: new Date(legionLedger().startedAt * 1000).toISOString(),
      quarantined: legionLedger().quarantine,
      analysts: leaderboard().map((r) => ({ id: r.id, name: r.name, side: r.side, status: r.status, influence: r.influence, why: r.why, judged: r.score.calls, open: r.openCalls, paid: r.paidCalls, lost: r.losingCalls })),
    },
    tradeReviews: exits.length ? (() => { const bars = storedCandles(); return exits.map((e) => reviewTrade(e, bars[e.asset ?? ""] ?? [])).filter(Boolean); })() : [],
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
