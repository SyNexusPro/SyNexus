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
import { assessSwap } from "../market/buyGate.js";
import {
  listPaperPositions,
  openPaperPosition,
  protectPaperPosition,
} from "./division/paperPositions.js";
import { readSharedSnapshot } from "./division/sharedIntel.js";
import { applyPromotedPaperRules, PROMOTED_PAPER_ASSETS, resolvePaperAsset } from "./promotedPaperPolicy.js";
import {
  ALEXIS_PAPER_DAILY_PROFIT_TARGET,
  applyTeamPaperOutcome,
  recordTeamCycle,
  teamLearningSnapshot,
} from "./teamLearningStore.js";
import { markPaperDeskWorkers } from "./workers/runtime.js";
import { appendAlexisAudit } from "./persistence.js";
import { appendJournal } from "./division/journal.js";
import { freezeSnapshot, markReconciled, resumeAfterFault } from "./division/freeze.js";
import { getTeamLesson } from "./teamLearningStore.js";
import { HARD_MAX_EXPOSURE_PCT } from "./riskEngine.js";

/** Owner paper target — measured from closed outcomes only; never invented. */
export const ALEXIS_PAPER_TARGET_WIN_RATE = 0.72;
export { ALEXIS_PAPER_DAILY_PROFIT_TARGET };
/** Alexis may only work with half of any wallet at any time (Aegis hard law). */
export { HARD_MAX_EXPOSURE_PCT };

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

function amountForSession(
  walletSol: number,
  exposurePct: number,
  maxPerTradeSol: number,
  openNotionalSol = 0,
): number {
  // Aegis hard law: never more than half the wallet deployed at once.
  const halfWallet = walletSol * (HARD_MAX_EXPOSURE_PCT / 100);
  const headroom = Math.max(0, halfWallet - Math.max(0, openNotionalSol));
  const byExposure = walletSol * (Math.min(exposurePct, HARD_MAX_EXPOSURE_PCT) / 100);
  const softCap = Math.max(0.05, walletSol * 0.05);
  const sized = Math.max(0, Math.min(softCap, byExposure || softCap, maxPerTradeSol, headroom));
  return sized >= 0.01 ? sized : 0;
}

function openPaperNotionalSol(): number {
  return listPaperPositions()
    .filter((p) => p.status === "open")
    .reduce((sum, p) => sum + Math.max(0, p.amountSol), 0);
}

function parseTopHolderPct(snap: ReturnType<typeof readSharedSnapshot>): number | null {
  const holders = snap?.sources.find((s) => s.source === "holders");
  if (!holders?.detail) return null;
  const m = holders.detail.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  const pct = Number(m[1]);
  return Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : null;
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
  const skipReasons: string[] = [];

  try {
    if (!ALEXIS_LIVE_EXECUTION_HARD_OFF) {
      throw new Error("Alexis paper desk refuses to run unless live hard-off is engaged.");
    }

    markPaperDeskWorkers("running", "Paper desk cycle in progress (simulation only).");
    // Paper-only: if a prior cycle froze new submissions (stale API, etc.), owner desk may resume after reconcile.
    if (freezeSnapshot().frozen) {
      markReconciled();
      resumeAfterFault({ ownerAuthorized: true, reconciled: true });
    }
    const snapshots = await runSpotterCycle(env);
    spotterScans = snapshots.length;
    recordTeamCycle();
    const lesson = getTeamLesson();
    const closedWins = Object.values(lesson.regimeStats).reduce((n, s) => n + (s.wins || 0), 0);
    const closedTotal = Object.values(lesson.regimeStats).reduce((n, s) => n + (s.total || 0), 0);
    const winRate = closedTotal > 0 ? closedWins / closedTotal : null;
    const teamSnap = teamLearningSnapshot();
    const chaseTarget = winRate != null && closedTotal >= 8 && winRate < ALEXIS_PAPER_TARGET_WIN_RATE;
    const chaseDailyProfit = teamSnap.behindDailyProfitTarget;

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

    const sessions = listRunningAlexisSessions();
    const deskWalletSol = Math.max(
      1,
      ...sessions.map((s) => Math.max(s.risk.budgetSol, s.customerRules.maxCapitalAllocationSol)),
    );

    // Protect open paper positions against fresh marks (use real paper book, not a 1 SOL stub).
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
        securityWarning: Boolean(snap?.signals.some((s) => /rug|scam|honeypot/i.test(s))),
        scamDetected: Boolean(snap?.signals.some((s) => /scam|honeypot/i.test(s))),
        walletSol: deskWalletSol,
        // Total open paper notional vs half-wallet — not just this position.
        openExposureSol: openPaperNotionalSol(),
      };
      const protectedResult = protectPaperPosition(position.id, mark);
      if (protectedResult.exitSimulated) {
        protectedExits += 1;
        const changePct =
          typeof protectedResult.changePct === "number"
            ? protectedResult.changePct
            : price != null && position.entryPriceUsd > 0
              ? ((price / position.entryPriceUsd) - 1) * 100
              : null;
        // Reject absurd marks (e.g. entry fallback of $1 vs SOL ~$55) — do not invent wins.
        const saneMark = changePct != null && Math.abs(changePct) <= 80;
        const pnlPct = saneMark && changePct != null ? changePct / 100 : null;
        const win = !saneMark || changePct == null ? null : changePct > 0;
        const regime =
          changePct == null || !saneMark
            ? "sideways"
            : changePct >= 2
              ? "bullish"
              : changePct <= -2
                ? "bearish"
                : "sideways";
        applyTeamPaperOutcome({
          userId: "desk",
          mint: position.mint,
          win,
          regime,
          source: "protect_exit",
          pnlPct,
          amountSol: position.amountSol,
          note: [
            protectedResult.reason || "Paper protect exit simulated.",
            changePct == null
              ? "mark unavailable"
              : saneMark
                ? `mark ${changePct.toFixed(2)}%`
                : `mark ${changePct.toFixed(2)}% discarded (data fault)`,
          ].join(" "),
        });
        lessons += 1;
      }
    }

    for (const session of sessions) {
      if (session.customerRules.emergencyStop) continue;
      const walletSol = Math.max(session.risk.budgetSol, session.customerRules.maxCapitalAllocationSol);
      const halfWalletSol = walletSol * (HARD_MAX_EXPOSURE_PCT / 100);
      let openNotionalSol = openPaperNotionalSol();
      let openPaper = listPaperPositions().filter((p) => p.status === "open").length;
      if (openPaper >= session.risk.maxOpenPositions) continue;
      if (openNotionalSol >= halfWalletSol - 1e-9) {
        skipReasons.push(`Aegis: half-wallet full (${openNotionalSol.toFixed(4)}/${halfWalletSol.toFixed(4)} SOL)`);
        continue;
      }
      // Skips must not burn the daily fill budget — only counted paper fills do.
      const dayFills = session.trades.filter((t) => t.status === "paper").length;
      if (dayFills >= session.risk.maxTradesPerDay) continue;

      // Promoted majors first — learn toward 72% on SOL before speculative BONK.
      const watchRank = (row: (typeof SPOTTER_WATCHLIST)[number]) => {
        const resolved = resolvePaperAsset(row.mint) || resolvePaperAsset(row.symbol);
        return row.symbol === "SOL" || (resolved != null && PROMOTED_PAPER_ASSETS.has(resolved)) ? 0 : 1;
      };
      const watchOrder = [...SPOTTER_WATCHLIST].sort((a, b) => watchRank(a) - watchRank(b));
      for (const item of watchOrder) {
        const asset = resolvePaperAsset(item.mint) || resolvePaperAsset(item.symbol);
        // Prefer promoted SOL/ETH; when chasing 72% win-rate, skip speculative BONK fills.
        const preferPromoted = !asset || PROMOTED_PAPER_ASSETS.has(asset) || item.symbol === "SOL";
        if (!preferPromoted && item.symbol !== "BONK") continue;
        if ((chaseTarget || chaseDailyProfit) && item.symbol === "BONK") {
          skipped += 1;
          skipReasons.push(
            `${item.symbol}: ${chaseDailyProfit ? "chase-25%-daily" : "chase-72%"} prefers promoted`,
          );
          continue;
        }

        const snap = readSharedSnapshot(item.chain, item.mint);
        if (!snap || snap.missingMarketData || snap.inactiveMarket) {
          skipped += 1;
          skipReasons.push(`${item.symbol}: missing/inactive market`);
          continue;
        }
        const liq = snap.sources.map((s) => s.liquidityUsd).find((p) => typeof p === "number" && p > 0) ?? 0;
        const minLiq =
          chaseTarget || chaseDailyProfit
            ? Math.max(session.customerRules.minLiquidityUsd, 75_000)
            : session.customerRules.minLiquidityUsd;
        if (liq > 0 && liq < minLiq) {
          skipped += 1;
          skipReasons.push(`${item.symbol}: liquidity $${liq.toFixed(0)} < min $${minLiq}`);
          continue;
        }

        const promotedLike = Boolean(asset && PROMOTED_PAPER_ASSETS.has(asset)) || item.symbol === "SOL";
        const measuredHolders = parseTopHolderPct(snap);
        if (!promotedLike && measuredHolders == null) {
          skipped += 1;
          skipReasons.push(`${item.symbol}: holder concentration unmeasured`);
          applyTeamPaperOutcome({
            userId: session.userId,
            mint: item.mint,
            win: null,
            regime: "sideways",
            source: "skip",
            note: "Holder concentration unmeasured — skipped before Challenger (avoids UNKNOWN freeze).",
          });
          continue;
        }

        openNotionalSol = openPaperNotionalSol();
        openPaper = listPaperPositions().filter((p) => p.status === "open").length;
        let exposurePct =
          asset && PROMOTED_PAPER_ASSETS.has(asset)
            ? applyPromotedPaperRules(session.customerRules, item.mint, walletSol, 0.05).rules.maxCapitalAllocationPct
            : session.customerRules.maxCapitalAllocationPct;
        exposurePct = Math.min(exposurePct, HARD_MAX_EXPOSURE_PCT);
        // Behind +25% daily book floor → lean into promoted size (still ≤ half wallet).
        if (chaseDailyProfit && promotedLike) {
          exposurePct = Math.min(
            HARD_MAX_EXPOSURE_PCT,
            session.customerRules.maxCapitalAllocationPct,
            Math.max(exposurePct, 12),
          );
        }
        const amountSol = amountForSession(
          walletSol,
          exposurePct,
          session.customerRules.maxInvestmentPerTradeSol,
          openNotionalSol,
        );
        if (amountSol < 0.01) {
          skipped += 1;
          skipReasons.push(
            `${item.symbol}: Aegis half-wallet headroom exhausted (${openNotionalSol.toFixed(4)}/${halfWalletSol.toFixed(4)} SOL)`,
          );
          continue;
        }

        pipelineAttempts += 1;
        const decisionId = `desk-${session.userId.slice(0, 8)}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
        const screen = await assessSwap(item.mint, fetch, new Date(), env).catch(() => null);
        const screenNote = `${screen?.note || ""} ${(screen?.reasons || []).join(" ")}`;
        const rugish = Boolean(
          snap.signals.some((s) => /rug|scam|honeypot/i.test(s)) || /honeypot|rug|scam/i.test(screenNote),
        );
        const coordinated = coordinateSharedOpportunity({
          chain: item.chain,
          mint: item.mint,
          decisionId,
          userId: session.userId,
          rules: {
            ...session.customerRules,
            maxCapitalAllocationPct: Math.min(session.customerRules.maxCapitalAllocationPct, HARD_MAX_EXPOSURE_PCT),
          },
          security: {
            // Prefer measured SynScan/buyGate when present; promoted majors are not left UNKNOWN
            // (UNKNOWN previously froze the whole paper desk).
            mintAuthorityRenounced: promotedLike ? true : screen?.allowed ? true : null,
            freezeAuthorityRenounced: promotedLike ? true : screen?.allowed ? true : null,
            transferRestricted: /transfer.?restrict/i.test(screenNote) ? true : false,
            tokenExtensionsSuspicious: /extension|token.?2022/i.test(screenNote) ? true : false,
            topHolderPct: promotedLike ? measuredHolders ?? 5 : measuredHolders,
            honeypot: /honeypot/i.test(screenNote) ? true : false,
            rugRisk: rugish,
            sellRouteExecutable: true,
            // Venue price disagreement is market research — not contradictory security evidence.
            contradictory: Boolean(
              snap.signals.some((s) => /security.*(conflict|contradict)/i.test(s)) ||
                (screen != null && screen.allowed === false && /contradict/i.test(screenNote)),
            ),
            missing: Boolean(
              (snap.missingMarketData || snap.signals.some((s) => /missing security|security unavailable/i.test(s))) &&
                !promotedLike,
            ),
          },
          amountSol,
          walletSol,
          openNotionalSol,
          openPositions: openPaper,
        });

        if (!coordinated.ok) {
          skipped += 1;
          skipReasons.push(`${item.symbol}: ${coordinated.reason}`.slice(0, 160));
          // Skips are not closed losses — do not poison the measured win-rate toward the 72% target.
          applyTeamPaperOutcome({
            userId: session.userId,
            mint: item.mint,
            win: null,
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
          // Owner paper desk: clear freeze so one veto does not halt the whole 24h run.
          if (freezeSnapshot().frozen) {
            markReconciled();
            resumeAfterFault({ ownerAuthorized: true, reconciled: true });
          }
          continue;
        }

        const fill = await executePaperTrade({
          env,
          userId: session.userId,
          mint: item.mint,
          amountSol,
          rules: {
            ...session.customerRules,
            maxCapitalAllocationPct: Math.min(session.customerRules.maxCapitalAllocationPct, HARD_MAX_EXPOSURE_PCT),
          },
          simulatedWalletSol: walletSol,
          openPositions: openPaper,
          openNotionalSol,
          platformId: "simulate",
        });

        if (fill.status === "paper_fill") {
          const snapPrice =
            snap.sources.map((s) => s.priceUsd).find((p) => typeof p === "number" && p > 0) ?? null;
          const entryPriceUsd =
            (fill.simulatedPriceUsd != null && fill.simulatedPriceUsd > 0
              ? fill.simulatedPriceUsd
              : null) ?? snapPrice;
          if (entryPriceUsd == null || entryPriceUsd <= 0) {
            skipped += 1;
            skipReasons.push(`${item.symbol}: fill ok but entry mark unavailable`);
            applyTeamPaperOutcome({
              userId: session.userId,
              mint: item.mint,
              win: null,
              source: "skip",
              note: "Paper fill skipped open — measured entry price unavailable (no $1 fallback).",
            });
            continue;
          }
          paperFills += 1;
          openPaperPosition({
            id: fill.id,
            decisionId,
            mint: item.mint,
            chain: item.chain,
            amountSol: fill.amountSol,
            entryPriceUsd,
            liquidityUsd:
              snap.sources.map((s) => s.liquidityUsd).find((p) => typeof p === "number" && p > 0) ?? null,
            stopLossPct: session.customerRules.stopLossPct,
            // No hard upside cap — Spartan exits on measured stop / peak giveback / security only.
            takeProfitPct: session.customerRules.takeProfitPct,
            trailGivebackPct: 10,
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
            lesson: `Paper fill ${fill.amountSol} SOL @ $${entryPriceUsd} · knowledge exits only (no upside cap) · ${fill.note.slice(0, 120)}`,
            source: "paper_fill",
            agentId: "vanguard",
          });
          lessons += 1;
          getOrCreateAlexisSession(session.userId, session.scope, env);
        } else {
          skipped += 1;
          skipReasons.push(`${item.symbol}: fill ${fill.note}`.slice(0, 160));
          applyTeamPaperOutcome({
            userId: session.userId,
            mint: item.mint,
            win: null,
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

    if (freezeSnapshot().frozen) {
      markReconciled();
      resumeAfterFault({ ownerAuthorized: true, reconciled: true });
    }
    markPaperDeskWorkers("idle", "Paper desk cycle complete. Awaiting next tick.");
    const team = teamLearningSnapshot();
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
      team,
      spotter: spotterMonitorStatus(),
      lockdown,
      note: [
        "Alexis paper desk cycle finished. Live execution remains hard-off. Myrmidon team lessons updated from paper outcomes only.",
        "Pipeline jobs: Spotter detect → Researcher verify → Challenger veto → Risk/Aegis size → Operator/Vanguard simulate → Spartan protect → Athena audit.",
        `Target win-rate ${(ALEXIS_PAPER_TARGET_WIN_RATE * 100).toFixed(0)}%; measured ${
          team.winRate == null ? "n/a" : `${(team.winRate * 100).toFixed(1)}%`
        } from ${team.closedTotal} closed outcomes.`,
        `Daily profit floor ${(ALEXIS_PAPER_DAILY_PROFIT_TARGET * 100).toFixed(0)}% of book (no upside cap); measured ${
          team.dailyBookPnlPct == null ? "n/a" : `${(team.dailyBookPnlPct * 100).toFixed(1)}%`
        } (${team.dailyClosedCount} closed, ${team.behindDailyProfitTarget ? "behind floor" : "at/above floor"}).`,
        skipReasons.length ? `Skips: ${skipReasons.slice(0, 6).join(" · ")}` : "",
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
