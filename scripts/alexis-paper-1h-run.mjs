#!/usr/bin/env node
/**
 * Owner 1-hour Alexis paper desk: 100 pipeline cycles, measured closed returns only.
 * Live trading stays hard-off. Challenger veto, Aegis 50% wallet, and paper simulate only.
 * Does not force 100 fills — skips/vetoes are counted, not invented as trades.
 */
import { mkdirSync, writeFileSync, appendFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = process.env.ALEXIS_PAPER_1H_OUT_DIR
  ? (process.env.ALEXIS_PAPER_1H_OUT_DIR.startsWith("/")
      ? process.env.ALEXIS_PAPER_1H_OUT_DIR
      : join(root, process.env.ALEXIS_PAPER_1H_OUT_DIR))
  : join(root, "docs/testing-reports/alexis-paper-1h-20261224");
mkdirSync(outDir, { recursive: true });

const DURATION_MS = Number(process.env.ALEXIS_PAPER_1H_MS || 60 * 60 * 1000);
const TARGET_CYCLES = Math.max(1, Number(process.env.ALEXIS_PAPER_1H_CYCLES || 100) || 100);
const OWNER_USER = process.env.ALEXIS_PAPER_OWNER_USER_ID || "owner-paper-1h";
const BUDGET_USD = Math.max(100, Number(process.env.ALEXIS_PAPER_BUDGET_USD || 1000) || 1000);
const TARGET_WIN_RATE = 0.72;
const DAILY_PROFIT_TARGET = 0.25;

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

// Isolated process-local paper book — do not mix this burst into shared customer storage.
for (const key of ["SUPABASE_DB_URL", "POSTGRES_URL", "DATABASE_URL"]) process.env[key] = "";
process.env.ALEXIS_RISK_GUARD = process.env.ALEXIS_RISK_GUARD || "1";

async function load(rel) {
  return import(pathToFileURL(join(root, rel)).href);
}

const { describeBook, closedBook } = await load("scripts/alexis-risk-opt/closed-book.ts");
const startedAt = Date.now();
const endsAt = startedAt + DURATION_MS;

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
      targetCycles: TARGET_CYCLES,
      durationMs: DURATION_MS,
      budgetUsd: BUDGET_USD,
      solUsd,
      budgetSol,
      targetWinRate: TARGET_WIN_RATE,
      dailyProfitTarget: DAILY_PROFIT_TARGET,
      liveTrading: false,
      copyTrading: false,
      futuresExecution: false,
      riskGuard: process.env.ALEXIS_RISK_GUARD,
      isolatedBook: true,
      note: "100 pipeline cycles in 1 hour. Fills only when Spotter+Researcher+Challenger+Risk+Operator evidence passes. Closed outcomes only. Live hard-off.",
    },
    null,
    2,
  ),
);

const { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveLockdownSnapshot } = await load("lib/server/alexis/liveLockdown.ts");
const { getOrCreateAlexisSession, controlAlexisSession, updateAlexisSession, listRunningAlexisSessions } =
  await load("lib/server/alexis/sessions.ts");
const { markReconciled, resumeAfterFault, freezeSnapshot } = await load("lib/server/alexis/division/freeze.ts");
const { runAlexisPaperDeskCycle, stopAlexisPaperDeskInterval, listPaperExitLedger } = await load(
  "lib/server/alexis/paperDeskLoop.ts",
);
const { startSpotterMonitor, stopSpotterMonitor } = await load("lib/server/alexis/division/spotterMonitor.ts");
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
      takeProfitPct: 500,
      maxTradesPerDay: TARGET_CYCLES,
      maxOpenPositions: 6,
      copyWallets: [],
    },
    customerRules: {
      maxCapitalAllocationSol: budgetSol,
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
startSpotterMonitor(process.env);
stopAlexisPaperDeskInterval();

const cyclesPath = join(outDir, "cycles.jsonl");
const exitsPath = join(outDir, "exits.jsonl");
const statusPath = join(outDir, "STATUS.md");
const summaryPath = join(outDir, "SUMMARY.json");

let totals = {
  cycles: 0,
  paperFills: 0,
  skipped: 0,
  lessons: 0,
  protectedExits: 0,
  spotterScans: 0,
  errors: 0,
};
let exitsWritten = 0;

function writeStatus(extra = {}) {
  const positions = listPaperPositions();
  const open = positions.filter((p) => p.status === "open");
  const exited = positions.filter((p) => p.status === "exit_simulated");
  const team = teamLearningSnapshot();
  const book = closedBook(listPaperExitLedger(), budgetSol);
  const remainingMs = Math.max(0, endsAt - Date.now());
  const body = [
    `# Alexis paper desk — 1 hour / 100 cycles`,
    ``,
    `**Started:** ${new Date(startedAt).toISOString()}`,
    `**Ends:** ${new Date(endsAt).toISOString()}`,
    `**Updated:** ${new Date().toISOString()}`,
    `**Remaining:** ${Math.round(remainingMs / 1000)}s`,
    `**Live trading:** OFF (hard-off)`,
    `**Paper book:** ~$${BUDGET_USD} (≈ ${budgetSol} SOL @ $${solUsd})`,
    `**Aegis:** ≤50% of wallet`,
    `**Target:** 100 pipeline cycles in 1 hour. Closed outcomes only. No invented fills.`,
    ``,
    `## Totals`,
    ``,
    `- Cycles: ${totals.cycles} / ${TARGET_CYCLES}`,
    `- Paper fills: ${totals.paperFills}`,
    `- Skipped / vetoed: ${totals.skipped}`,
    `- Protected exits: ${totals.protectedExits}`,
    `- Open paper positions: ${open.length}`,
    `- Simulated exits: ${exited.length}`,
    `- Errors: ${totals.errors}`,
    `- Measured win rate: ${team.winRate == null ? "n/a (need closed outcomes)" : `${(team.winRate * 100).toFixed(1)}%`}`,
    `- Daily book PnL: ${team.dailyBookPnlPct == null ? "n/a" : `${(team.dailyBookPnlPct * 100).toFixed(2)}%`}`,
    `- Closed book net: ${book.netSol == null ? "n/a" : `${book.netSol.toFixed(6)} SOL`} (${book.scored} priced closes)`,
    ``,
    extra.note ? `## Note\n\n${extra.note}\n` : "",
    `## Closed book`,
    ``,
    describeBook(listPaperExitLedger(), budgetSol),
    ``,
  ].join("\n");
  writeFileSync(statusPath, body);
  writeFileSync(
    summaryPath,
    JSON.stringify(
      {
        ...totals,
        startedAt: new Date(startedAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
        updatedAt: new Date().toISOString(),
        remainingMs,
        targetCycles: TARGET_CYCLES,
        budgetUsd: BUDGET_USD,
        budgetSol,
        solUsd,
        closedBook: book,
        winRate: team.winRate,
        dailyBookPnlPct: team.dailyBookPnlPct,
        liveHardOff: true,
        liveTrading: false,
        openPositions: open.length,
        simulatedExits: exited.length,
        runningSessions: listRunningAlexisSessions().length,
        team,
        lockdown: liveLockdownSnapshot(process.env),
        note: extra.note || null,
      },
      null,
      2,
    ),
  );
}

async function oneCycle() {
  try {
    const cycle = await runAlexisPaperDeskCycle(process.env);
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
        cycle: totals.cycles,
        paperFills: cycle.paperFills,
        skipped: cycle.skipped,
        lessons: cycle.lessons,
        protectedExits: cycle.protectedExits,
        spotterScans: cycle.spotterScans,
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
        exits: totals.protectedExits,
        open: listPaperPositions().filter((p) => p.status === "open").length,
      }),
    );
  } catch (err) {
    totals.errors += 1;
    writeStatus({ note: err instanceof Error ? err.message : String(err) });
    console.error("[alexis-paper-1h]", err);
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

writeStatus({ note: "Armed. Isolated 1-hour paper book. First cycle starting." });
console.log(
  JSON.stringify({
    started: true,
    until: new Date(endsAt).toISOString(),
    targetCycles: TARGET_CYCLES,
    outDir,
    liveTrading: false,
  }),
);

while (Date.now() < endsAt) {
  const remainingCycles = Math.max(1, TARGET_CYCLES - totals.cycles);
  const remainingMs = endsAt - Date.now();
  if (totals.cycles < TARGET_CYCLES || remainingMs > 15_000) {
    await oneCycle();
  }
  if (Date.now() >= endsAt) break;
  if (totals.cycles >= TARGET_CYCLES) {
    const wait = Math.min(15_000, Math.max(1_000, endsAt - Date.now()));
    await sleep(wait);
    continue;
  }
  const pace = Math.max(3_000, Math.min(45_000, Math.floor((endsAt - Date.now()) / remainingCycles)));
  await sleep(pace);
}

stopAlexisPaperDeskInterval();
stopSpotterMonitor();
writeStatus({ note: "1-hour window complete. Live trading remained off. Closed outcomes only." });
console.log(
  JSON.stringify({
    tag: "ALEXIS_1H_DONE",
    done: true,
    ...totals,
    closedBook: closedBook(listPaperExitLedger(), budgetSol),
    winRate: teamLearningSnapshot().winRate,
    dailyBookPnlPct: teamLearningSnapshot().dailyBookPnlPct,
    liveTrading: false,
  }),
);
process.exit(0);
