/**
 * Continuous Alexis paper desk — Spotter → team pipeline → paper fills → learn.
 * Live trading stays hard-off. Background-capable (cron + in-process interval).
 */
import { randomUUID } from "node:crypto";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveLockdownSnapshot } from "./liveLockdown.js";
import { listRunningAlexisSessions, getOrCreateAlexisSession } from "./sessions.js";
import { executePaperTrade } from "./paperEngine.js";
import { recordPaperLesson } from "./learning.js";
import { runSpotterCycle, SPOTTER_WATCHLIST, startSpotterMonitor, spotterMonitorStatus } from "./division/spotterMonitor.js";
import { coordinateSharedOpportunity } from "./division/coordinator.js";
import {
  listPaperPositions,
  openPaperPosition,
  protectPaperPosition,
} from "./division/paperPositions.js";
import { readSharedSnapshot } from "./division/sharedIntel.js";
import { applyPromotedPaperRules, PROMOTED_PAPER_ASSETS, resolvePaperAsset } from "./promotedPaperPolicy.js";
import { applyTeamPaperOutcome, recordTeamCycle, teamLearningSnapshot } from "./teamLearningStore.js";
import { markPaperDeskWorkers } from "./workers/runtime.js";
import { appendAlexisAudit } from "./persistence.js";
import { appendJournal } from "./division/journal.js";

type Env = Record<string, string | undefined>;

export type PaperDeskCycleReport = {
  ok: true;
  simulationOnly: true;
  liveTrading: false;
  liveHardOff: true;
  sessionsProcessed: number;
  spotterScans: number;
  pipelineAttempts: number;
  paperFills: number;
  skipped: number;
  protectedExits: number;
  lessons: number;
  team: ReturnType<typeof teamLearningSnapshot>;
  spotter: ReturnType<typeof spotterMonitorStatus>;
  lockdown: ReturnType<typeof liveLockdownSnapshot>;
  note: string;
};

let deskTimer: ReturnType<typeof setInterval> | null = null;
let deskRunning = false;
let lastReport: PaperDeskCycleReport | null = null;

export function paperDeskLoopStatus() {
  return {
    intervalArmed: Boolean(deskTimer),
    deskRunning,
    lastReport,
    simulationOnly: true as const,
    liveTrading: false as const,
  };
}

export function stopAlexisPaperDeskInterval() {
  if (deskTimer) clearInterval(deskTimer);
  deskTimer = null;
  return paperDeskLoopStatus();
}

/** In-process continuous loop (dev / long-lived Node). Cron covers serverless. */
export function startAlexisPaperDeskInterval(env: Env, intervalMs?: number) {
  const ms = Math.max(
    60_000,
    Number(intervalMs ?? env.ALEXIS_PAPER_DESK_INTERVAL_MS ?? 120_000) || 120_000,
  );
  if (deskTimer) return paperDeskLoopStatus();
  startSpotterMonitor(env);
  deskTimer = setInterval(() => {
    void runAlexisPaperDeskCycle(env).catch(() => undefined);
  }, ms);
  deskTimer.unref?.();
  void runAlexisPaperDeskCycle(env).catch(() => undefined);
  return paperDeskLoopStatus();
}

function amountForSession(walletSol: number, exposurePct: number): number {
  return Math.max(0.01, Math.min(0.1, walletSol * (exposurePct / 100)));
}

/**
 * One full paper desk cycle for all running sessions.
 * Spotter discovers → Myrmidon/five-agent review → paper fill → learn.
 */
export async function runAlexisPaperDeskCycle(env: Env): Promise<PaperDeskCycleReport> {
  if (deskRunning) {
    return (
      lastReport ?? {
        ok: true,
        simulationOnly: true,
        liveTrading: false,
        liveHardOff: true,
        sessionsProcessed: 0,
        spotterScans: 0,
        pipelineAttempts: 0,
        paperFills: 0,
        skipped: 0,
        protectedExits: 0,
        lessons: 0,
        team: teamLearningSnapshot(),
        spotter: spotterMonitorStatus(),
        lockdown: liveLockdownSnapshot(env),
        note: "Desk cycle already running.",
      }
    );
  }
  deskRunning = true;
  const lockdown = liveLockdownSnapshot(env);
  let spotterScans = 0;
  let pipelineAttempts = 0;
  let paperFills = 0;
  let skipped = 0;
  let protectedExits = 0;
  let lessons = 0;

  try {
    if (!ALEXIS_LIVE_EXECUTION_HARD_OFF) {
      throw new Error("Alexis paper desk refuses to run unless live hard-off is engaged.");
    }

    markPaperDeskWorkers("running", "Paper desk cycle in progress (simulation only).");
    const snapshots = await runSpotterCycle(env);
    spotterScans = snapshots.length;
    recordTeamCycle();

    // Fail-soft macro context for the desk (never a trade signal).
    let macroNote = "";
    try {
      const [
        { fetchCoinalyzeMajorsBrief, coinalyzeConfigured },
        { fetchSantimentMajorsBrief, santimentConfigured },
        { fetchArkhamProbeBrief, arkhamConfigured },
      ] = await Promise.all([
        import("../market/coinalyze.js"),
        import("../market/santiment.js"),
        import("../market/arkham.js"),
      ]);
      const parts: string[] = [];
      if (coinalyzeConfigured(env)) {
        parts.push((await fetchCoinalyzeMajorsBrief(env)).summary);
      }
      if (santimentConfigured(env)) {
        parts.push(await fetchSantimentMajorsBrief(env));
      }
      if (arkhamConfigured(env)) {
        parts.push((await fetchArkhamProbeBrief(env)).summary);
      }
      macroNote = parts.filter(Boolean).join(" | ").slice(0, 600);
      if (macroNote) {
        appendJournal({
          kind: "agent_decision",
          simulated: true,
          payload: {
            agent: "alexis-paper-desk",
            role: "macro_context",
            note: macroNote,
            liveTrading: false,
          },
        });
      }
    } catch {
      macroNote = "";
    }

    // Protect open paper positions against fresh marks.
    for (const position of listPaperPositions().filter((p) => p.status === "open")) {
      const snap = readSharedSnapshot(position.chain, position.mint);
      const price =
        snap?.sources.map((s) => s.priceUsd).find((p) => typeof p === "number" && p > 0) ?? null;
      const liq =
        snap?.sources.map((s) => s.liquidityUsd).find((p) => typeof p === "number" && p > 0) ?? null;
      const mark = {
        priceUsd: price,
        liquidityUsd: liq,
        previousLiquidityUsd: position.liquidityUsd,
        permissionsChanged: false,
        suspiciousWhale: Boolean(snap?.signals.some((s) => /whale|concentration/i.test(s))),
        securityWarning: Boolean(snap?.signals.some((s) => /rug|scam|security|missing/i.test(s))),
        scamDetected: Boolean(snap?.signals.some((s) => /scam|honeypot/i.test(s))),
        walletSol: 1,
        openExposureSol: position.amountSol,
      };
      const protectedResult = protectPaperPosition(position.id, mark);
      if (protectedResult.exitSimulated) {
        protectedExits += 1;
        applyTeamPaperOutcome({
          userId: "desk",
          mint: position.mint,
          win: null,
          source: "protect_exit",
          note: protectedResult.reason || "Paper protect exit simulated.",
        });
        lessons += 1;
      }
    }

    const sessions = listRunningAlexisSessions();
    for (const session of sessions) {
      if (session.customerRules.emergencyStop) continue;
      const walletSol = Math.max(session.risk.budgetSol, session.customerRules.maxCapitalAllocationSol);
      const openPaper = session.trades.filter((t) => t.status === "paper").length;
      if (openPaper >= session.risk.maxOpenPositions) continue;
      const dayTrades = session.trades.filter((t) => t.status === "paper" || t.status === "skipped").length;
      if (dayTrades >= session.risk.maxTradesPerDay) continue;

      for (const item of SPOTTER_WATCHLIST) {
        const asset = resolvePaperAsset(item.mint) || resolvePaperAsset(item.symbol);
        // Prefer promoted SOL/ETH desk overlays; still allow watchlist paper research for others.
        const preferPromoted = !asset || PROMOTED_PAPER_ASSETS.has(asset) || item.symbol === "SOL";
        if (!preferPromoted && item.symbol !== "BONK") continue;

        const snap = readSharedSnapshot(item.chain, item.mint);
        if (!snap || snap.missingMarketData || snap.inactiveMarket) {
          skipped += 1;
          continue;
        }

        const amountSol = amountForSession(
          walletSol,
          asset && PROMOTED_PAPER_ASSETS.has(asset)
            ? applyPromotedPaperRules(session.customerRules, item.mint, walletSol, 0.05).rules.maxCapitalAllocationPct
            : session.customerRules.maxCapitalAllocationPct,
        );

        pipelineAttempts += 1;
        const decisionId = `desk-${session.userId.slice(0, 8)}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
        const coordinated = coordinateSharedOpportunity({
          chain: item.chain,
          mint: item.mint,
          decisionId,
          userId: session.userId,
          security: {
            mintAuthorityRenounced: null,
            freezeAuthorityRenounced: null,
            transferRestricted: null,
            tokenExtensionsSuspicious: null,
            topHolderPct: null,
            honeypot: false,
            rugRisk: Boolean(snap.signals.some((s) => /rug|scam|honeypot/i.test(s))),
            sellRouteExecutable: true,
            contradictory: Boolean(snap.signals.some((s) => /difference between venues/i.test(s))),
            missing: Boolean(snap.missingMarketData || snap.signals.some((s) => /missing|unavailable/i.test(s))),
          },
          amountSol,
          walletSol,
        });

        if (!coordinated.ok) {
          skipped += 1;
          applyTeamPaperOutcome({
            userId: session.userId,
            mint: item.mint,
            win: false,
            regime: "sideways",
            source: "skip",
            note: coordinated.reason,
          });
          await recordPaperLesson({
            env,
            userId: session.userId,
            topic: `${item.symbol || item.mint} pipeline`,
            lesson: coordinated.reason,
            source: "skip",
            agentId: "spotter-researcher",
          });
          lessons += 1;
          continue;
        }

        const fill = await executePaperTrade({
          env,
          userId: session.userId,
          mint: item.mint,
          amountSol,
          rules: session.customerRules,
          simulatedWalletSol: walletSol,
          openPositions: openPaper,
          platformId: "simulate",
        });

        if (fill.status === "paper_fill") {
          paperFills += 1;
          const price = fill.simulatedPriceUsd ?? 0;
          openPaperPosition({
            id: fill.id,
            decisionId,
            mint: item.mint,
            chain: item.chain,
            amountSol: fill.amountSol,
            entryPriceUsd: price > 0 ? price : 1,
            liquidityUsd:
              snap.sources.map((s) => s.liquidityUsd).find((p) => typeof p === "number" && p > 0) ?? null,
            stopLossPct: session.customerRules.stopLossPct,
            exposurePct: session.customerRules.maxCapitalAllocationPct,
          });
          applyTeamPaperOutcome({
            userId: session.userId,
            mint: item.mint,
            win: null,
            regime: "bullish",
            source: "paper_fill",
            note: fill.note.slice(0, 240),
          });
          await recordPaperLesson({
            env,
            userId: session.userId,
            topic: `${item.symbol || item.mint} paper fill`,
            lesson: `Paper fill ${fill.amountSol} SOL · ${fill.note.slice(0, 160)}`,
            source: "paper_fill",
            agentId: "vanguard",
          });
          lessons += 1;
          getOrCreateAlexisSession(session.userId, session.scope, env);
        } else {
          skipped += 1;
          applyTeamPaperOutcome({
            userId: session.userId,
            mint: item.mint,
            win: false,
            source: fill.status === "skipped" ? "veto" : "skip",
            note: fill.note.slice(0, 240),
          });
          await recordPaperLesson({
            env,
            userId: session.userId,
            topic: `${item.symbol || item.mint} skip`,
            lesson: fill.note.slice(0, 200),
            source: fill.status === "skipped" ? "veto" : "skip",
            agentId: "aegis",
          });
          lessons += 1;
        }
      }
    }

    markPaperDeskWorkers("idle", "Paper desk cycle complete. Awaiting next tick.");
    const report: PaperDeskCycleReport = {
      ok: true,
      simulationOnly: true,
      liveTrading: false,
      liveHardOff: true,
      sessionsProcessed: sessions.length,
      spotterScans,
      pipelineAttempts,
      paperFills,
      skipped,
      protectedExits,
      lessons,
      team: teamLearningSnapshot(),
      spotter: spotterMonitorStatus(),
      lockdown,
      note: [
        "Alexis paper desk cycle finished. Live execution remains hard-off. Team lessons updated from paper outcomes only.",
        macroNote ? `Macro context: ${macroNote}` : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
    lastReport = report;
    await appendAlexisAudit(env, {
      userId: "alexis-desk",
      kind: "paper",
      payload: {
        kind: "paper_desk_cycle",
        sessionsProcessed: report.sessionsProcessed,
        paperFills: report.paperFills,
        skipped: report.skipped,
        lessons: report.lessons,
        liveTrading: false,
      },
    }).catch(() => undefined);
    return report;
  } finally {
    deskRunning = false;
  }
}
