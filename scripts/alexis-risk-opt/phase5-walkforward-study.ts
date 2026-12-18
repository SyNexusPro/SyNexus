/**
 * Phase 5 — Isolated Alexis & Myrmidon Diagnostic + Walk-Forward / Out-of-Sample Study.
 *
 * Strictly offline & isolated from TestFlight release code and the running paper process.
 * Preserves 50% Aegis hard cap, 8% max stop, Challenger veto, and realistic fees/slippage.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

import { evaluateImprovedPaper } from "../../lib/server/alexis/performance/engine.js";
import { computeMarketFeatures } from "../../lib/server/alexis/performance/marketFeatures.js";
import { FEATURE_PARAMS, VALIDATED_RISK_STACK } from "../../lib/server/alexis/performance/riskGuard.js";
import type { AssetId, Candle } from "../../lib/server/alexis/performance/strategies.js";
import { buildMyrmidonRoster } from "../../lib/server/alexis/myrmidon/inventory.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveExecutionPermitted } from "../../lib/server/alexis/liveLockdown.js";
import { HARD_MAX_EXPOSURE_PCT } from "../../lib/server/alexis/riskEngine.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../..");
const LAB_ROOT = resolve(REPO, "docs/testing-reports/alexis-risk-opt-20261216");
const OUT_DIR = resolve(REPO, "docs/testing-reports/final-testflight-remediation-20261217");

const ASSETS: AssetId[] = ["SOL", "BTC", "ETH"];
const INITIAL_USD = 1000;

function loadBars(folder: string, asset: AssetId): Candle[] {
  const manifest = JSON.parse(readFileSync(resolve(LAB_ROOT, folder, "_manifest.json"), "utf8"));
  const fetchedAt = Date.parse(manifest.fetchedAt);
  const raw = JSON.parse(readFileSync(resolve(LAB_ROOT, folder, `${asset}.json`), "utf8")) as Candle[];
  return raw.filter((b) => (b.t + 3600) * 1000 <= fetchedAt);
}

type Candidate = {
  id: string;
  description: string;
  overrides: Partial<typeof VALIDATED_RISK_STACK>;
};

const CANDIDATES: Candidate[] = [
  {
    id: "S0_CURRENT_GUARD",
    description: "Current VALIDATED_RISK_STACK (8% stop, 5%/60% net trail, 14/48 SMA, 4-bar fast exit, sideways ON, 70bps RT)",
    overrides: { stopLossPct: 8 },
  },
  {
    id: "S1_BULL_ONLY_WIDER_TREND",
    description: "Bull-only (sideways OFF), wider 24/72 SMA, 7-bar exit confirm, 4x edge multiple, 48h cooldown, 8% stop",
    overrides: {
      stopLossPct: 8,
      allowSidewaysEntries: false,
      fastWindow: 24,
      trendWindow: 72,
      confirmExitBars: 6,
      minEdgeMultiple: 4,
      cooldownBars: 48,
    },
  },
  {
    id: "S2_HIGHER_TF_ATR_TRAIL",
    description: "Bull-only + 96h higher-TF filter + 12h min hold + 3.0x ATR trail + 9-bar trend exit, 4x edge, 8% stop",
    overrides: {
      stopLossPct: 8,
      allowSidewaysEntries: false,
      higherTfBars: 96,
      minHoldBars: 12,
      atrTrailMult: 3.0,
      confirmExitBars: 8,
      minEdgeMultiple: 4,
      cooldownBars: 48,
    },
  },
  {
    id: "S3_LOW_CHURN_SWING",
    description: "Swing horizon (36/120 SMA, 16h momentum, 16h min hold, 9-bar exit, sideways OFF, 5x edge, 72h cooldown)",
    overrides: {
      stopLossPct: 8,
      allowSidewaysEntries: false,
      fastWindow: 36,
      trendWindow: 120,
      momentumWindow: 16,
      confirmExitBars: 8,
      minHoldBars: 16,
      minEdgeMultiple: 5,
      cooldownBars: 72,
    },
  },
  {
    id: "S4_STRICT_REGIME_VOL",
    description: "Strict bull-only + non-volatile + 1.25x volume + 24/96 SMA + 7-bar exit + 4x edge, 8% stop",
    overrides: {
      stopLossPct: 8,
      allowSidewaysEntries: false,
      allowVolatileEntries: false,
      minVolumeRatio: 1.25,
      fastWindow: 24,
      trendWindow: 96,
      confirmExitBars: 6,
      minEdgeMultiple: 4,
      cooldownBars: 48,
    },
  },
  {
    id: "S5_SWING_STRESS_100BPS",
    description: "S3_LOW_CHURN_SWING under stressed 1.00% round-trip cost (35bps fee + 15bps slippage each side)",
    overrides: {
      stopLossPct: 8,
      allowSidewaysEntries: false,
      fastWindow: 36,
      trendWindow: 120,
      momentumWindow: 16,
      confirmExitBars: 8,
      minHoldBars: 16,
      minEdgeMultiple: 5,
      cooldownBars: 72,
      feeRate: 0.0035,
      slippageRate: 0.0015,
    },
  },
];

function evalWindow(
  seriesByAsset: Array<{ asset: AssetId; bars: Candle[] }>,
  candidate: Candidate,
  tradeFrom: number,
  tradeToExclusive?: number,
) {
  const settingsBase = { ...VALIDATED_RISK_STACK, ...candidate.overrides };
  // Enforce Aegis 50% hard cap invariant (never weaken safety controls)
  if (settingsBase.exposurePct > HARD_MAX_EXPOSURE_PCT) {
    throw new Error(`Exposure ${settingsBase.exposurePct}% exceeds Aegis hard cap ${HARD_MAX_EXPOSURE_PCT}%`);
  }

  let totalNetUsd = 0;
  let totalFeesUsd = 0;
  let wins = 0;
  let losses = 0;
  let gainsUsd = 0;
  let lostUsd = 0;
  let maxDdPct = 0;
  const exitReasons: Record<string, number> = {};

  for (const { asset, bars } of seriesByAsset) {
    const slice = tradeToExclusive ? bars.slice(0, tradeToExclusive) : bars;
    const features = slice.map((_, i) =>
      computeMarketFeatures(slice.slice(Math.max(0, i - 400), i), FEATURE_PARAMS),
    );
    const stats = evaluateImprovedPaper(
      slice,
      { ...settingsBase, asset },
      {
        tradeFrom,
        learnOnline: false,
        useConsensus: false,
        deskReplay: "guard",
        featuresAt: (i) => features[i] ?? null,
      },
    );
    const book = INITIAL_USD / ASSETS.length;
    let balance = book;
    let peak = book;
    for (const t of stats.trades) {
      const sizeUsd = (balance * settingsBase.exposurePct) / 100;
      const units = (sizeUsd * (1 - settingsBase.feeRate)) / t.entryPrice;
      const pnlUsd = units * t.exitPrice * (1 - settingsBase.feeRate) - sizeUsd;
      const feesUsd = (sizeUsd + units * t.exitPrice) * settingsBase.feeRate;
      balance += pnlUsd;
      peak = Math.max(peak, balance);
      const dd = ((peak - balance) / peak) * 100;
      if (dd > maxDdPct) maxDdPct = dd;
      totalNetUsd += pnlUsd;
      totalFeesUsd += feesUsd;
      if (pnlUsd > 0) {
        wins += 1;
        gainsUsd += pnlUsd;
      } else {
        losses += 1;
        lostUsd += -pnlUsd;
      }
      exitReasons[t.exitReason] = (exitReasons[t.exitReason] ?? 0) + 1;
    }
  }

  const trades = wins + losses;
  const winRatePct = trades ? Number(((wins / trades) * 100).toFixed(2)) : null;
  const profitFactor = lostUsd > 0 ? Number((gainsUsd / lostUsd).toFixed(3)) : gainsUsd > 0 ? Infinity : null;
  const expectancyUsd = trades ? Number((totalNetUsd / trades).toFixed(3)) : null;
  return {
    trades,
    wins,
    losses,
    winRatePct,
    netUsd: Number(totalNetUsd.toFixed(2)),
    netReturnPct: Number(((totalNetUsd / INITIAL_USD) * 100).toFixed(2)),
    feesUsd: Number(totalFeesUsd.toFixed(2)),
    maxRealizedDrawdownPct: Number(maxDdPct.toFixed(2)),
    profitFactor,
    expectancyUsd,
    exitReasons,
  };
}

function summarizeSkips(jsonlPath: string) {
  const lines = readFileSync(jsonlPath, "utf8").split("\n").filter(Boolean);
  const reasons: Record<string, number> = {};
  let fills = 0;
  let cycles = 0;
  for (const line of lines) {
    try {
      const row = JSON.parse(line) as { skipped?: number; fills?: number; notes?: string[]; results?: Array<{ reason?: string; status?: string }> };
      cycles += 1;
      fills += row.fills ?? 0;
      for (const r of row.results ?? []) {
        const key = (r.reason || r.status || "unknown").slice(0, 72);
        reasons[key] = (reasons[key] ?? 0) + 1;
      }
    } catch {
      /* ignore */
    }
  }
  return { cycles, fills, topReasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]).slice(0, 10) };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });

  // 1) Verify Myrmidon 100-agent roster & safety invariants
  const roster = buildMyrmidonRoster();
  const divisions: Record<string, number> = {};
  let anySubmitLive = 0;
  for (const s of roster) {
    divisions[s.division] = (divisions[s.division] ?? 0) + 1;
    if (s.maySubmitOrders) anySubmitLive += 1;
  }

  // 2) Load 2025 out-of-sample & 2026 walk-forward series
  const series2025 = ASSETS.map((asset) => ({ asset, bars: loadBars("entry-2025", asset) }));
  const series2026 = ASSETS.map((asset) => ({ asset, bars: loadBars("data", asset) }));
  const len2026 = series2026[0]!.bars.length;
  const foldSize = Math.floor((len2026 - 480) / 3);
  const folds2026 = [
    { name: "2026_FOLD_1", from: 480, to: 480 + foldSize },
    { name: "2026_FOLD_2", from: 480 + foldSize, to: 480 + foldSize * 2 },
    { name: "2026_FOLD_3", from: 480 + foldSize * 2, to: len2026 },
  ];

  const comparison = CANDIDATES.map((cand) => {
    const oos2025 = evalWindow(series2025, cand, 480);
    const full2026 = evalWindow(series2026, cand, 480);
    const wfFolds = folds2026.map((f) => ({
      fold: f.name,
      ...evalWindow(series2026, cand, f.from, f.to),
    }));
    const positiveFolds = wfFolds.filter((f) => f.netUsd > 0).length;
    return {
      id: cand.id,
      description: cand.description,
      oos2025,
      full2026,
      walkForward2026: { positiveFolds, totalFolds: wfFolds.length, folds: wfFolds },
    };
  });

  // 3) Read live paper-24h-net-trail & historical paper-24h-guard-on without touching PID 15385
  const liveNetTrail = JSON.parse(readFileSync(resolve(LAB_ROOT, "paper-24h-net-trail/SUMMARY.json"), "utf8"));
  const guardOn720 = JSON.parse(readFileSync(resolve(LAB_ROOT, "paper-24h-guard-on/SUMMARY.json"), "utf8"));
  const guardOnSkips = summarizeSkips(resolve(LAB_ROOT, "paper-24h-guard-on/cycles.jsonl"));
  const netTrailSkips = summarizeSkips(resolve(LAB_ROOT, "paper-24h-net-trail/cycles.jsonl"));

  const report = {
    generatedAt: new Date().toISOString(),
    safetyInvariants: {
      ALEXIS_LIVE_EXECUTION_HARD_OFF,
      liveExecutionPermittedUnderForcedEnv: liveExecutionPermitted({ ALEXIS_LIVE_TRADING: "true", ALEXIS_LIVE_APPROVED: "true" }),
      HARD_MAX_EXPOSURE_PCT,
      myrmidonCount: roster.length,
      myrmidonMaySubmitOrdersCount: anySubmitLive,
      myrmidonDivisions: divisions,
    },
    livePaperNetTrailSnapshot: {
      cycles: liveNetTrail.cycles,
      paperFills: liveNetTrail.paperFills,
      skipped: liveNetTrail.skipped,
      openPositions: liveNetTrail.openPositions,
      closedBook: liveNetTrail.closedBook,
      updatedAt: liveNetTrail.updatedAt,
      endsAt: liveNetTrail.endsAt,
      skipDiagnostic: netTrailSkips,
    },
    priorGuarded720Snapshot: {
      cycles: guardOn720.cycles,
      paperFills: guardOn720.paperFills,
      skipped: guardOn720.skipped,
      skipDiagnostic: guardOnSkips,
    },
    isolatedStrategyComparison: comparison,
  };

  writeFileSync(resolve(OUT_DIR, "PHASE5_ALEXIS_WALKFORWARD.json"), JSON.stringify(report, null, 2));
  console.log("=== PHASE 5 SAFETY INVARIANTS ===");
  console.log(JSON.stringify(report.safetyInvariants, null, 2));
  console.log("=== PHASE 5 ISOLATED STRATEGY COMPARISON (OOS 2025 + FULL 2026 + 3-FOLD WALK-FORWARD) ===");
  for (const row of comparison) {
    console.log(
      `${row.id.padEnd(26)} | 2025 OOS: ${String(row.oos2025.trades).padStart(3)} tr, WR ${String(row.oos2025.winRatePct ?? "n/a").padStart(6)}%, Net $${String(row.oos2025.netUsd).padStart(7)}, PF ${String(row.oos2025.profitFactor ?? "n/a").padStart(5)}, DD ${row.oos2025.maxRealizedDrawdownPct}%, Fees $${row.oos2025.feesUsd} | 2026: ${String(row.full2026.trades).padStart(3)} tr, WR ${String(row.full2026.winRatePct ?? "n/a").padStart(6)}%, Net $${String(row.full2026.netUsd).padStart(7)}, PF ${String(row.full2026.profitFactor ?? "n/a").padStart(5)}, DD ${row.full2026.maxRealizedDrawdownPct}%, WF ${row.walkForward2026.positiveFolds}/3`,
    );
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
