#!/usr/bin/env node
/**
 * Run Alexis paper desk continuously for 24h (local long-lived Node).
 * Live trading stays hard-off. Copy trading stays disabled. No futures execution.
 * Writes cycle logs + a rolling STATUS.md for the owner report.
 */
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env.ALEXIS_PAPER_24H_OUT_DIR
  ? (process.env.ALEXIS_PAPER_24H_OUT_DIR.startsWith("/")
      ? process.env.ALEXIS_PAPER_24H_OUT_DIR
      : join(root, process.env.ALEXIS_PAPER_24H_OUT_DIR))
  : join(root, "docs/testing-reports/titan-pro-final-integration-20261214/alexis-paper-24h");
mkdirSync(outDir, { recursive: true });

const DURATION_MS = Number(process.env.ALEXIS_PAPER_24H_MS || 24 * 60 * 60 * 1000);
const INTERVAL_MS = Math.max(60_000, Number(process.env.ALEXIS_PAPER_DESK_INTERVAL_MS || 120_000) || 120_000);
const OWNER_USER = process.env.ALEXIS_PAPER_OWNER_USER_ID || "owner-paper-24h";
const BUDGET_USD = Math.max(100, Number(process.env.ALEXIS_PAPER_BUDGET_USD || 1000) || 1000);
const TARGET_WIN_RATE = Math.min(0.95, Math.max(0.5, Number(process.env.ALEXIS_PAPER_TARGET_WIN_RATE || 0.72) || 0.72));
const DAILY_PROFIT_TARGET = Math.min(
  1,
  Math.max(0.05, Number(process.env.ALEXIS_PAPER_DAILY_PROFIT_TARGET || 0.25) || 0.25),
);

function loadEnvLocal() {
  const p = join(root, ".env.local");
  if (!existsSync(p)) return;
  for (const line of readFileSync(p, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvLocal();

async function load(rel) {
  return import(pathToFileURL(join(root, rel)).href);
}

const trial = process.env.ALEXIS_PAPER_NET_TRAIL === "1";
const measuredEntry = process.env.ALEXIS_PAPER_ENTRY_EVIDENCE === "1";
if (measuredEntry && !trial) throw new Error("Entry study requires an isolated net-trail trial.");
const { NET_PROFIT_TRAIL } = await load("lib/server/alexis/division/netProfitTrail.ts");
const { riskGuardEnabled, roundTripCostPct } = await load("lib/server/alexis/performance/riskGuard.ts");
if (trial && (!riskGuardEnabled(process.env) || !process.env.ALEXIS_PAPER_24H_OUT_DIR ||
  ["STARTED.json", "cycles.jsonl", "exits.jsonl"].some((name) => existsSync(join(outDir, name))))) {
  throw new Error("Net trail requires the risk guard and a new, separate evaluation directory.");
}
const profitTrail = trial ? { ...NET_PROFIT_TRAIL, roundTripCostPct: roundTripCostPct() } : null;
if (trial) {
  // Keep the experiment's audit and learning records out of shared customer storage.
  for (const key of ["SUPABASE_DB_URL", "POSTGRES_URL", "DATABASE_URL"]) process.env[key] = "";
}
const { describeBook, closedBook } = await load("scripts/alexis-risk-opt/closed-book.ts");
const startedAt = Date.now();
const endsAt = startedAt + DURATION_MS;
const cyclesPath = join(outDir, "cycles.jsonl");
const statusPath = join(outDir, "STATUS.md");
const summaryPath = join(outDir, "SUMMARY.json");

async function estimateSolUsd() {
  try {
    const res = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd", {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return null;
    const json = await res.json();
    const px = Number(json?.solana?.usd);
    return Number.isFinite(px) && px > 1 ? px : null;
  } catch {
    return null;
  }
}

const solUsd = await estimateSolUsd();
if (solUsd == null) throw new Error("No measured SOL/USD price available to size the paper book.");
const budgetSol = Math.max(0.5, Math.round((BUDGET_USD / solUsd) * 1000) / 1000);

writeFileSync(
  join(outDir, "STARTED.json"),
  JSON.stringify(
    {
      startedAt: new Date(startedAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      intervalMs: INTERVAL_MS,
      profitTrail,
      measuredEntry,
      budgetUsd: BUDGET_USD,
      solUsd,
      budgetSol,
      targetWinRate: TARGET_WIN_RATE,
      dailyProfitTarget: DAILY_PROFIT_TARGET,
      liveTrading: false,
      copyTrading: false,
      futuresExecution: false,
      note: "Paper spot desk only with ~$1000 book. Owner targets ≥72% win rate and ≥25% daily book profit (measured, never invented). Copy off. Futures intel-only.",
    },
    null,
    2,
  ),
  { flag: trial ? "wx" : "w" },
);

const {
  ALEXIS_LIVE_EXECUTION_HARD_OFF,
  liveLockdownSnapshot,
} = await load("lib/server/alexis/liveLockdown.ts");
const { getOrCreateAlexisSession, controlAlexisSession, updateAlexisSession, listRunningAlexisSessions } =
  await load("lib/server/alexis/sessions.ts");
const { markReconciled, resumeAfterFault, freezeSnapshot } = await load("lib/server/alexis/division/freeze.ts");
const { runAlexisPaperDeskCycle, paperDeskLoopStatus, stopAlexisPaperDeskInterval, listPaperExitLedger } = await load(
  "lib/server/alexis/paperDeskLoop.ts",
);
const { startSpotterMonitor, stopSpotterMonitor } = await load(
  "lib/server/alexis/division/spotterMonitor.ts",
);
const { listPaperPositions } = await load("lib/server/alexis/division/paperPositions.ts");
const { teamLearningSnapshot } = await load("lib/server/alexis/teamLearningStore.ts");

if (!ALEXIS_LIVE_EXECUTION_HARD_OFF) {
  console.error("Refusing to run: live hard-off must stay engaged.");
  process.exit(1);
}

getOrCreateAlexisSession(OWNER_USER, "owner", process.env);
updateAlexisSession(
  OWNER_USER,
  {
    mode: "paper",
    risk: {
      budgetSol,
      maxLossSol: Math.max(0.25, budgetSol * 0.2),
      stopLossPct: 8,
      // takeProfitPct kept for compatibility only — Spartan does not hard-cap winners.
      takeProfitPct: 500,
      maxTradesPerDay: 200,
      maxOpenPositions: 6,
      copyWallets: [],
    },
    customerRules: {
      maxCapitalAllocationSol: budgetSol,
      // Soft preference ≤15%; hard law still clamps everything to 50% of wallet.
      maxCapitalAllocationPct: 15,
      maxInvestmentPerTradeSol: Math.max(0.05, budgetSol * 0.08),
      dailyLossLimitSol: Math.max(0.25, budgetSol * 0.15),
      weeklyLossLimitSol: Math.max(0.75, budgetSol * 0.35),
      maxSimultaneousPositions: 6,
      minLiquidityUsd: 25_000,
      stopLossPct: 8,
      takeProfitPct: 500,
      requireManualApproval: false,
      copyTradingEnabled: false,
      copyWallets: [],
      emergencyStop: false,
      approvedPlatforms: ["jupiter", "simulate"],
    },
    setupStep: 7,
  },
  process.env,
  "owner",
);
controlAlexisSession(OWNER_USER, "start", process.env, "owner");
if (freezeSnapshot().frozen) {
  markReconciled();
  resumeAfterFault({ ownerAuthorized: true, reconciled: true });
}
// Spotter only — this script owns the desk cadence so cycles do not collide / unref-exit.
startSpotterMonitor(process.env);
stopAlexisPaperDeskInterval();

let totals = {
  cycles: 0,
  paperFills: 0,
  skipped: 0,
  lessons: 0,
  protectedExits: 0,
  spotterScans: 0,
  errors: 0,
};

function writeStatus(extra = {}) {
  const desk = paperDeskLoopStatus();
  const positions = listPaperPositions();
  const open = positions.filter((p) => p.status === "open");
  const exited = positions.filter((p) => p.status === "exit_simulated");
  const sessions = listRunningAlexisSessions();
  const body = [
    `# Alexis paper desk — 24h run`,
    ``,
    `**Started:** ${new Date(startedAt).toISOString()}`,
    `**Ends:** ${new Date(endsAt).toISOString()}`,
    `**Updated:** ${new Date().toISOString()}`,
    `**Live trading:** OFF (hard-off)`,
    ...(measuredEntry ? ["**Entry study:** require positive after-cost follow-through on at least eight prior non-overlapping 12-hour observations."] : []),
    ...(profitTrail ? [`**Additional net trail:** arm at +${profitTrail.armPct}%, retain ${profitTrail.retain * 100}% of peak net gain; ${profitTrail.stopPct}% stop. No guaranteed fill.`] : []),
    `**Copy trading:** OFF (policy)`,
    `**Futures execution:** OFF (Coinalyze = funding/OI intel only)`,
    `**Paper book:** ~$${BUDGET_USD} (≈ ${budgetSol} SOL @ $${solUsd})`,
    `**Target win rate:** ${(TARGET_WIN_RATE * 100).toFixed(0)}% (measured from closed outcomes only)`,
    `**Daily profit floor:** ≥${(DAILY_PROFIT_TARGET * 100).toFixed(0)}% of book — **no upside cap** (measured exits only; buy/sell on evidence)`,
    `**Wallet exposure:** Alexis may use at most **50%** of the paper wallet at any time (Aegis)`,
    ``,
    `## Totals`,
    ``,
    `- Cycles: ${totals.cycles}`,
    `- Paper fills: ${totals.paperFills}`,
    `- Skipped: ${totals.skipped}`,
    `- Lessons: ${totals.lessons}`,
    `- Protected exits: ${totals.protectedExits}`,
    `- Spotter scans (sum): ${totals.spotterScans}`,
    `- Errors: ${totals.errors}`,
    `- Running sessions: ${sessions.length}`,
    `- Open paper positions: ${open.length}`,
    `- Simulated exits: ${exited.length}`,
    `- Desk interval armed: ${desk.intervalArmed}`,
    `- Measured win rate: ${teamLearningSnapshot().winRate == null ? "n/a (need closed outcomes)" : `${(teamLearningSnapshot().winRate * 100).toFixed(1)}%`}`,
    `- Daily book PnL: ${teamLearningSnapshot().dailyBookPnlPct == null ? "n/a" : `${(teamLearningSnapshot().dailyBookPnlPct * 100).toFixed(1)}%`} (floor ${(DAILY_PROFIT_TARGET * 100).toFixed(0)}%; ${teamLearningSnapshot().behindDailyProfitTarget ? "behind floor" : "at/above floor"}; no upside cap)`,
    `- Freeze: ${freezeSnapshot().frozen ? freezeSnapshot().reasons.join(",") : "clear"}`,
    ``,
    `## Modes`,
    ``,
    `| Mode | Status |`,
    `| --- | --- |`,
    `| Paper spot trading | ACTIVE (simulated fills only) |`,
    `| Copy trading | DISABLED — not evaluated as live or paper copy fills |`,
    `| Futures / perps | INTEL ONLY via Coinalyze — no futures paper orders |`,
    ``,
    `## Team (each keeps its job)`,
    ``,
    `| Role / division | Job this run |`,
    `| --- | --- |`,
    `| Spotter | Detect SOL/BONK watchlist by mint |`,
    `| Researcher | Verify price / liquidity / quotes |`,
    `| Challenger | Security veto (no Alexis override) |`,
    `| Risk / Aegis | Half of any wallet max at any time (50% hard law) |`,
    `| Operator / Vanguard | Paper simulate fills only |`,
    `| Spartan | Knowledge exits: stop / peak giveback / security — no upside cap |`,
    `| Athena | Journal measured outcomes toward 72% WR / ≥25% day floor |`,
    `| Hermes → Hera | Report only — no orders |`,
    ``,
    `- Preferred regimes: ${(teamLearningSnapshot().preferredRegimes || []).join(", ") || "none yet"}`,
    `- Blocked regimes: ${(teamLearningSnapshot().blockedRegimes || []).join(", ") || "none yet"}`,
    `- Specialist accuracy keys: ${Object.keys(teamLearningSnapshot().specialistAccuracy || {}).join(", ") || "n/a"}`,
    ``,
    ...(trial ? ["## Graduated net trail — realized paper results", "", describeBook(listPaperExitLedger(), budgetSol), ""] : []),
    extra.note ? `## Note\n\n${extra.note}\n` : "",
  ].join("\n");
  writeFileSync(statusPath, body);
  const team = teamLearningSnapshot();
  writeFileSync(
    summaryPath,
    JSON.stringify(
      {
        ...totals,
        startedAt: new Date(startedAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        updatedAt: new Date().toISOString(),
        profitTrail,
        measuredEntry,
        closedBook: closedBook(listPaperExitLedger(), budgetSol),
        budgetUsd: BUDGET_USD,
        budgetSol,
        solUsd,
        targetWinRate: TARGET_WIN_RATE,
        dailyProfitTarget: DAILY_PROFIT_TARGET,
        winRate: team.winRate,
        dailyBookPnlPct: team.dailyBookPnlPct,
        behindDailyProfitTarget: team.behindDailyProfitTarget,
        liveHardOff: true,
        copyTrading: false,
        futuresExecution: false,
        openPositions: open.length,
        simulatedExits: exited.length,
        runningSessions: sessions.length,
        team,
        lockdown: liveLockdownSnapshot(process.env),
      },
      null,
      2,
    ),
  );
}

let exitsWritten = 0;
const exitsPath = join(outDir, "exits.jsonl");

async function oneCycle() {
  try {
    const cycle = await runAlexisPaperDeskCycle(process.env);
    // Every paper exit, wins and losses, with the exact trigger text. Nothing is filtered.
    const ledger = listPaperExitLedger();
    for (; exitsWritten < ledger.length; exitsWritten += 1) {
      appendFileSync(exitsPath, `${JSON.stringify(ledger[exitsWritten])}\n`);
    }
    totals.cycles += 1;
    totals.paperFills += cycle.paperFills || 0;
    totals.skipped += cycle.skipped || 0;
    totals.lessons += cycle.lessons || 0;
    totals.protectedExits += cycle.protectedExits || 0;
    totals.spotterScans += cycle.spotterScans || 0;
    appendFileSync(
      cyclesPath,
      `${JSON.stringify({
        at: new Date().toISOString(),
        paperFills: cycle.paperFills,
        skipped: cycle.skipped,
        lessons: cycle.lessons,
        protectedExits: cycle.protectedExits,
        spotterScans: cycle.spotterScans,
        sessionsProcessed: cycle.sessionsProcessed,
        note: cycle.note,
      })}\n`,
    );
    writeStatus();
    console.log(
      JSON.stringify({
        at: new Date().toISOString(),
        cycle: totals.cycles,
        fills: totals.paperFills,
        skipped: totals.skipped,
        open: listPaperPositions().filter((p) => p.status === "open").length,
      }),
    );
  } catch (err) {
    totals.errors += 1;
    writeStatus({ note: err instanceof Error ? err.message : String(err) });
    console.error("[alexis-paper-24h]", err);
  }
}

writeStatus({ note: "Armed. First cycle starting." });
await oneCycle();

const timer = setInterval(() => {
  if (Date.now() >= endsAt) {
    clearInterval(timer);
    stopAlexisPaperDeskInterval();
    writeStatus({ note: "24h window complete. Live trading remained off." });
    console.log(JSON.stringify({ done: true, ...totals }));
    process.exit(0);
  }
  void oneCycle();
}, INTERVAL_MS);

// Keep the process alive for the full window (do not unref).
function shutdown(reason) {
  clearInterval(timer);
  stopAlexisPaperDeskInterval();
  stopSpotterMonitor();
  writeStatus({ note: reason });
  process.exit(0);
}
process.on("SIGINT", () => shutdown("Stopped early (SIGINT). Live trading remained off."));
process.on("SIGTERM", () => shutdown("Stopped early (SIGTERM). Live trading remained off."));

console.log(
  JSON.stringify({
    started: true,
    until: new Date(endsAt).toISOString(),
    intervalMs: INTERVAL_MS,
    outDir,
    liveTrading: false,
  }),
);
