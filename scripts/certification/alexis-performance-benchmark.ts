/**
 * Alexis performance upgrade — paper benchmarks only.
 * No live trading. No production deploy. No secret printing.
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { diagnosePaperTrades } from "../../lib/server/alexis/performance/diagnostics.js";
import {
  evaluateImprovedPaper,
  pricesToCandles,
  baselineStrategyFor,
} from "../../lib/server/alexis/performance/engine.js";
import { CANDIDATE_STRATEGIES, type AssetId, type Candle } from "../../lib/server/alexis/performance/strategies.js";
import { computeMarketFeatures } from "../../lib/server/alexis/performance/marketFeatures.js";
import { runWalkForward } from "../../lib/server/alexis/performance/walkForward.js";
import { PROMOTED_PAPER_ASSETS } from "../../lib/server/alexis/promotedPaperPolicy.js";
import { buildJournalRecord, persistJournalRecord } from "../../lib/server/alexis/performance/tradeJournal.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../../lib/server/alexis/liveLockdown.js";
import { probeHelius } from "../../lib/server/helius/client.js";
import { probeAlchemy } from "../../lib/server/alchemy/client.js";
import { probeFluxHealth } from "../../lib/server/market/fluxRpc.js";
import { fetchBirdeyePriceUsd } from "../../lib/server/market/birdeye.js";
import { fetchRaydiumMarket } from "../../lib/server/market/raydiumMarket.js";
import { fetchRugcheckSummary } from "../../lib/server/market/rugcheck.js";
import { buildDexMarketBrief } from "../../lib/server/market/dexscreener.js";

const OUT_DIR = "docs/testing-reports/titan-alexis-performance-20261211";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const PREVIOUS = {
  SOL: { winRate: 46.67, note: "prior completion forward/historical paper baseline" },
  BTC: { winRate: 28, note: "prior completion forward/historical paper baseline" },
  ETH: { winRate: 23, note: "prior completion forward/historical paper baseline" },
} as const;

function loadEnv() {
  try {
    for (const line of readFileSync(".env.local", "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const i = trimmed.indexOf("=");
      const key = trimmed.slice(0, i).trim();
      let value = trimmed.slice(i + 1).trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    /* env optional for candle benchmarks */
  }
}

async function timed<T>(label: string, fn: () => Promise<T>) {
  const started = Date.now();
  try {
    const value = await fn();
    return { label, ok: true, ms: Date.now() - started, detail: JSON.stringify(value).slice(0, 600) };
  } catch (error) {
    return { label, ok: false, ms: Date.now() - started, detail: error instanceof Error ? error.message : "failed" };
  }
}

/** Coinbase candles: [time, low, high, open, close, volume] */
async function fetchCandles(product: string, granularity: 3600 | 86400, pages: number): Promise<Candle[]> {
  const byTime = new Map<number, Candle>();
  const end = Math.floor(Date.now() / 1000);
  const span = granularity * 280;
  for (let page = 0; page < pages; page += 1) {
    const sliceEnd = end - page * span;
    const sliceStart = sliceEnd - span;
    const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${granularity}&start=${new Date(sliceStart * 1000).toISOString()}&end=${new Date(sliceEnd * 1000).toISOString()}`;
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`${product} HTTP ${response.status}`);
    const rows = (await response.json()) as number[][];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const t = row[0]!;
      byTime.set(t, { t, o: row[3]!, h: row[2]!, l: row[1]!, c: row[4]!, v: row[5]! });
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

function regimeBuckets(candles: Candle[]) {
  // Prefer the same feature classifier the paper engine uses (relative ATR),
  // with the prior return-window method as a coarse fallback bucket fill.
  const buckets = { bullish: 0, bearish: 0, sideways: 0, volatile: 0 };
  const window = 48;
  for (let i = window; i < candles.length; i += window) {
    const history = candles.slice(0, i);
    const features = computeMarketFeatures(history, {
      fastWindow: 14,
      trendWindow: 48,
      momentumWindow: 8,
      atrWindow: 14,
      volumeWindow: 24,
    });
    if (features) {
      if (features.regime === "volatile") buckets.volatile += 1;
      else if (features.regime === "bull") buckets.bullish += 1;
      else if (features.regime === "bear") buckets.bearish += 1;
      else buckets.sideways += 1;
      continue;
    }
    const slice = candles.slice(i - window, i);
    const first = slice[0]!.c;
    const last = slice[slice.length - 1]!.c;
    const change = first > 0 ? (last - first) / first : 0;
    if (change >= 0.03) buckets.bullish += 1;
    else if (change <= -0.03) buckets.bearish += 1;
    else buckets.sideways += 1;
  }
  return buckets;
}

function summarizeAgentAccuracy(stats: ReturnType<typeof evaluateImprovedPaper>) {
  return Object.fromEntries(
    Object.entries(stats.agentAccuracy).map(([role, row]) => [
      role,
      { accuracy: row.accuracy, samples: row.total },
    ]),
  );
}

async function main() {
  loadEnv();
  const env = process.env;
  mkdirSync(OUT_DIR, { recursive: true });

  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    liveExecutionHardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
    liveTradingEnabled: env.ALEXIS_LIVE_TRADING_ENABLED ?? "false",
    mode: "paper_simulation_only",
    previousBenchmarks: PREVIOUS,
    methodology: {
      fees: 0.0025,
      slippage: 0.001,
      lookAhead: "indicators use bars strictly before decision bar",
      walkForward: "anchored expanding train, fixed OOS test folds",
      promotion: "candidate promotes only when OOS beats baseline on win rate and return without overfitting flags",
      targetWinRate: "70-80% sustainable where realistically achievable — not fabricated",
      exitEngine: "ATR trail + delayed confirmExit + partial take-profit + optional higher-TF filter",
      deskOverlay: [...PROMOTED_PAPER_ASSETS],
    },
  };

  // API utilization — actual probes, not env-only.
  const api: Record<string, unknown> = {};
  api.helius = await timed("helius", async () => {
    const p = await probeHelius(env);
    return { configured: p.configured, ok: p.ok, reason: p.reason, slot: p.slot };
  });
  api.alchemy = await timed("alchemy", async () => {
    const p = await probeAlchemy(env, "eth-mainnet");
    return { configured: p.configured, ok: p.ok, reason: p.reason, blockNumber: p.blockNumber };
  });
  api.flux = await timed("flux", async () => {
    const p = await probeFluxHealth(env);
    return { ok: p.ok, freshness: p.freshness, slot: p.slot };
  });
  api.birdeye = await timed("birdeye", async () => {
    const p = await fetchBirdeyePriceUsd(BONK, env);
    return { ok: p.ok, freshness: p.freshness, priceUsd: p.priceUsd };
  });
  api.raydium = await timed("raydium", async () => {
    const p = await fetchRaydiumMarket(BONK, env);
    return { ok: p.ok, freshness: p.freshness, liquidityUsd: p.liquidityUsd, priceUsd: p.priceUsd };
  });
  api.rugcheck = await timed("rugcheck", async () => {
    const p = await fetchRugcheckSummary(BONK, env);
    return { ok: p.ok, freshness: p.freshness, scoreNormalised: p.scoreNormalised };
  });
  api.dexscreener = await timed("dexscreener", async () => {
    const p = await buildDexMarketBrief({ address: BONK, chainId: "solana", env });
    return { ok: p.ok, freshness: p.freshness, liquidityUsd: p.pair?.liquidity?.usd ?? null };
  });
  api.coinbaseCandles = { note: "verified via candle fetch below" };
  report.apis = api;

  const assets: Array<{ id: AssetId; product: string }> = [
    { id: "SOL", product: "SOL-USD" },
    { id: "BTC", product: "BTC-USD" },
    { id: "ETH", product: "ETH-USD" },
  ];

  const assetResults: Record<string, unknown> = {};

  for (const { id, product } of assets) {
    console.log(`Fetching candles for ${product}...`);
    // Hourly pages: ~280h each × 40 ≈ 11k bars (~15 months) for ≥1000 opportunities.
    let candles: Candle[] = [];
    try {
      candles = await fetchCandles(product, 3600, 40);
    } catch (error) {
      assetResults[id] = { error: error instanceof Error ? error.message : "candle_fetch_failed" };
      continue;
    }

    const closes = candles.map((c) => c.c);
    const baselineDiag = diagnosePaperTrades(closes);
    const baselineFull = evaluateImprovedPaper(candles, baselineStrategyFor(id), { useConsensus: false });
    const candidate = CANDIDATE_STRATEGIES[id];
    const improvedFull = evaluateImprovedPaper(candles, candidate);
    const walk = runWalkForward(candles, candidate, { folds: 5, trainFraction: 0.4, testFraction: 0.1 });

    const journalPath = `${OUT_DIR}/journal-${id}.jsonl`;
    persistJournalRecord(journalPath, buildJournalRecord(improvedFull));
    persistJournalRecord(journalPath, buildJournalRecord(baselineFull));

    const regimes = regimeBuckets(candles);

    assetResults[id] = {
      product,
      candleCount: candles.length,
      granularity: "1h",
      regimeWindows: regimes,
      previousWinRate: PREVIOUS[id].winRate,
      investigation: {
        baselineTrades: baselineDiag.summary.trades,
        baselineWinRate: baselineDiag.summary.winRate,
        failureCounts: baselineDiag.summary.failureCounts,
        stopExits: baselineDiag.summary.stopExits,
        trendExits: baselineDiag.summary.trendExits,
        targetExits: baselineDiag.summary.targetExits,
        lookAheadGuard: baselineDiag.summary.lookAheadGuard,
      },
      baseline: {
        strategyVersion: baselineFull.strategyVersion,
        opportunities: baselineFull.opportunities,
        executed: baselineFull.executed,
        rejected: baselineFull.rejected,
        wins: baselineFull.wins,
        winRate: baselineFull.winRate,
        returnPct: baselineFull.returnPct,
        maxDrawdownPct: baselineFull.maxDrawdownPct,
        profitFactor: baselineFull.profitFactor,
        riskReward: baselineFull.riskReward,
        feesPaid: baselineFull.feesPaid,
        slippagePaid: baselineFull.slippagePaid,
        endingEquity: baselineFull.endingEquity,
      },
      improved: {
        strategyVersion: improvedFull.strategyVersion,
        opportunities: improvedFull.opportunities,
        executed: improvedFull.executed,
        rejected: improvedFull.rejected,
        wins: improvedFull.wins,
        winRate: improvedFull.winRate,
        returnPct: improvedFull.returnPct,
        maxDrawdownPct: improvedFull.maxDrawdownPct,
        profitFactor: improvedFull.profitFactor,
        riskReward: improvedFull.riskReward,
        feesPaid: improvedFull.feesPaid,
        slippagePaid: improvedFull.slippagePaid,
        endingEquity: improvedFull.endingEquity,
        agentAccuracy: summarizeAgentAccuracy(improvedFull),
      },
      walkForward: {
        folds: walk.folds.length,
        oos: walk.oos,
        baselineOos: walk.baselineOos,
        promote: walk.promote,
        promoteReasons: walk.promoteReasons,
        rejectReasons: walk.rejectReasons,
        overfittingFlags: walk.overfittingFlags,
      },
      opportunityTargetMet: improvedFull.opportunities >= 1000 || baselineFull.opportunities >= 1000,
      declaredSuccess: false,
      successNote:
        "Improvements are declared successful only when walk-forward promote=true with independently validated OOS metrics. Full-sample win rate alone is not promotion.",
    };

    console.log(
      `${id}: bars=${candles.length} baselineWR=${baselineFull.winRate} improvedWR=${improvedFull.winRate} oosWR=${walk.oos.winRate} promote=${walk.promote} opps=${Math.max(baselineFull.opportunities, improvedFull.opportunities)}`,
    );
  }

  report.assets = assetResults;

  // Honest aggregate for owner report
  const summaryRows = (Object.keys(assetResults) as AssetId[]).map((id) => {
    const row = assetResults[id] as Record<string, unknown>;
    if (row.error) return { asset: id, error: row.error };
    const improved = row.improved as Record<string, unknown>;
    const walkForward = row.walkForward as Record<string, unknown>;
    return {
      asset: id,
      previousWinRate: PREVIOUS[id].winRate,
      baselineFullSampleWinRate: (row.baseline as Record<string, unknown>).winRate,
      improvedFullSampleWinRate: improved.winRate,
      oosWinRate: (walkForward.oos as Record<string, unknown>).winRate,
      oosReturnPct: (walkForward.oos as Record<string, unknown>).returnPct,
      promoted: walkForward.promote,
      opportunities: improved.opportunities,
      executed: improved.executed,
      rejected: improved.rejected,
    };
  });
  report.ownerSummary = summaryRows;

  writeFileSync(`${OUT_DIR}/PERFORMANCE_MEASUREMENTS.json`, JSON.stringify(report, null, 2));

  const md = renderOwnerReport(report, summaryRows);
  writeFileSync(`${OUT_DIR}/PERFORMANCE_OWNER_REPORT.md`, md);
  console.log(`Wrote ${OUT_DIR}/PERFORMANCE_OWNER_REPORT.md`);
}

function renderOwnerReport(report: Record<string, unknown>, summaryRows: unknown[]): string {
  const assets = report.assets as Record<string, Record<string, unknown>>;
  const lines: string[] = [];
  lines.push("# TITAN AI — Alexis Performance Upgrade Owner Report");
  lines.push("");
  lines.push(`Generated: ${report.generatedAt}`);
  lines.push("");
  lines.push("## Hard constraints");
  lines.push("");
  lines.push(`- Live execution hard-off: **${report.liveExecutionHardOff}**`);
  lines.push(`- Live trading enabled env: \`${report.liveTradingEnabled}\``);
  lines.push("- Mode: paper / simulation only. No live trading was enabled.");
  lines.push("- No new paid APIs were introduced.");
  lines.push("- Baseline SMA strategy retained for comparison; candidates promote only after OOS validation.");
  lines.push("");
  lines.push("## Previous vs updated win rates");
  lines.push("");
  lines.push("| Asset | Previous WR | Baseline full-sample WR | Improved full-sample WR | Walk-forward OOS WR | Promoted |");
  lines.push("| --- | ---: | ---: | ---: | ---: | --- |");
  for (const row of summaryRows as Array<Record<string, unknown>>) {
    if (row.error) {
      lines.push(`| ${row.asset} | — | — | — | — | error: ${row.error} |`);
      continue;
    }
    lines.push(
      `| ${row.asset} | ${row.previousWinRate}% | ${row.baselineFullSampleWinRate ?? "n/a"}% | ${row.improvedFullSampleWinRate ?? "n/a"}% | ${row.oosWinRate ?? "n/a"}% | ${row.promoted ? "YES" : "NO"} |`,
    );
  }
  lines.push("");
  lines.push("Full-sample win rates are diagnostic only. **Promotion requires walk-forward OOS superiority without overfitting flags.**");
  lines.push("");
  lines.push("## Per-asset metrics (improved candidate, full sample)");
  lines.push("");

  for (const id of ["SOL", "BTC", "ETH"] as AssetId[]) {
    const row = assets[id];
    if (!row || row.error) {
      lines.push(`### ${id}`);
      lines.push(`Fetch/evaluation error: ${row?.error ?? "missing"}`);
      lines.push("");
      continue;
    }
    const improved = row.improved as Record<string, number | string | null>;
    const baseline = row.baseline as Record<string, number | string | null>;
    const walk = row.walkForward as Record<string, unknown>;
    const inv = row.investigation as Record<string, unknown>;
    lines.push(`### ${id}`);
    lines.push("");
    lines.push(`- Candles: ${row.candleCount} (1h Coinbase)`);
    lines.push(`- Opportunities evaluated: improved=${improved.opportunities}, baseline=${baseline.opportunities} (target ≥1000: ${row.opportunityTargetMet ? "met" : "not met"})`);
    lines.push(`- Executed / rejected: ${improved.executed} / ${improved.rejected}`);
    lines.push(`- Net return after fees: ${improved.returnPct}% (baseline ${baseline.returnPct}%)`);
    lines.push(`- Max drawdown: ${improved.maxDrawdownPct}% (baseline ${baseline.maxDrawdownPct}%)`);
    lines.push(`- Profit factor: ${improved.profitFactor ?? "n/a"}`);
    lines.push(`- Risk-to-reward: ${improved.riskReward ?? "n/a"}`);
    lines.push(`- Fees paid (fraction of unit equity): ${improved.feesPaid}`);
    lines.push(`- Walk-forward OOS: WR=${(walk.oos as Record<string, unknown>).winRate ?? "n/a"}% return=${(walk.oos as Record<string, unknown>).returnPct}% promote=${walk.promote}`);
    lines.push(`- Promote reasons: ${(walk.promoteReasons as string[]).join("; ") || "none"}`);
    lines.push(`- Reject reasons: ${(walk.rejectReasons as string[]).join("; ") || "none"}`);
    lines.push(`- Overfitting flags: ${(walk.overfittingFlags as string[]).join("; ") || "none"}`);
    lines.push(`- Investigation failure modes (baseline): ${JSON.stringify(inv.failureCounts)}`);
    lines.push(`- Look-ahead guard: ${inv.lookAheadGuard}`);
    lines.push(`- Agent accuracy (on executed trades): ${JSON.stringify(improved.agentAccuracy)}`);
    lines.push("");
  }

  lines.push("## API functionality and utilization");
  lines.push("");
  const apis = report.apis as Record<string, { ok?: boolean; detail?: string; label?: string }>;
  for (const [name, result] of Object.entries(apis)) {
    if (name === "coinbaseCandles") {
      lines.push(`- coinbaseCandles: used for historical OHLCV (verified by successful candle counts above)`);
      continue;
    }
    lines.push(`- ${name}: ok=${result.ok} detail=${(result.detail ?? "").slice(0, 180)}`);
  }
  lines.push("");
  lines.push("## Remaining weaknesses");
  lines.push("");
  lines.push("- Hourly OHLC cannot fully proxy whale identity, order-book depth, or cross-venue liquidity; proxies are labeled as such.");
  lines.push("- Specialist historical accuracy weights start from priors until enough journaled outcomes accumulate.");
  lines.push("- 70–80% win rate is a target, not a guarantee; promotion is withheld when OOS evidence is insufficient or overfitting is detected.");
  lines.push("- High rejection rates improve selectivity but reduce trade count; profitability must be judged with profit factor and return, not win rate alone.");
  lines.push("");
  lines.push("## Recommended improvements");
  lines.push("");
  lines.push("1. Continue journaling paper outcomes and re-weight specialist accuracy monthly from verified results only.");
  lines.push("2. Add optional owner-approved data sources only after cost approval; do not add paid APIs silently.");
  lines.push("3. Expand multi-timeframe confirmation (1h entry + 4h trend) once more history is cached locally.");
  lines.push("4. Keep live trading hard-off until the owner explicitly approves after reviewing promote=true assets.");
  lines.push("5. Re-run this benchmark after each strategy parameter change; never declare success from in-sample metrics alone.");
  lines.push("");
  lines.push("## Success declaration");
  lines.push("");
  lines.push("Improvements are **not** declared successful unless walk-forward `promote=true` for that asset.");
  lines.push("This report records measured results without fabricating a 70–80% outcome.");
  lines.push("");
  return lines.join("\n");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
