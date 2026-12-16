/**
 * Shared helpers for the Alexis risk-optimization study. Paper backtests on real public candles only.
 */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { computeMarketFeatures, type MarketFeatures } from "../../lib/server/alexis/performance/marketFeatures.js";
import { evaluateImprovedPaper, type EngineStats, type EngineTrade } from "../../lib/server/alexis/performance/engine.js";
import type { AssetStrategy, Candle } from "../../lib/server/alexis/performance/strategies.js";

export const DATA_DIR = join(process.cwd(), "docs/testing-reports/alexis-risk-opt-20261216/data");
export const ASSETS = ["SOL", "BTC", "ETH", "LINK", "AVAX", "DOGE", "ADA", "XRP", "LTC", "DOT", "BONK", "UNI"] as const;
export type Sym = (typeof ASSETS)[number];

export const FEATURE_PARAMS = { fastWindow: 14, trendWindow: 48, momentumWindow: 8, atrWindow: 14, volumeWindow: 24, higherTfBars: 0 };
export const WARMUP = 120;

export type Segment = { name: "dev" | "val" | "holdout"; from: number; to: number };

export type AssetData = { sym: Sym; candles: Candle[]; features: (MarketFeatures | null)[]; segs: Segment[] };

export function loadAsset(sym: Sym, featureParams = FEATURE_PARAMS): AssetData | null {
  const p = join(DATA_DIR, `${sym}.json`);
  if (!existsSync(p)) return null;
  const candles = JSON.parse(readFileSync(p, "utf8")) as Candle[];
  const n = candles.length;
  const features: (MarketFeatures | null)[] = new Array(n).fill(null);
  for (let i = WARMUP; i < n; i += 1) {
    features[i] = computeMarketFeatures(candles.slice(Math.max(0, i - 400), i), featureParams);
  }
  const d = Math.floor(n * 0.5);
  const v = Math.floor(n * 0.75);
  return {
    sym,
    candles,
    features,
    segs: [
      { name: "dev", from: WARMUP, to: d },
      { name: "val", from: d, to: v },
      { name: "holdout", from: v, to: n },
    ],
  };
}

export function mkStrategy(over: Partial<AssetStrategy> & { version: string }): AssetStrategy {
  return {
    asset: "SOL",
    exposurePct: 25,
    stopLossPct: 12,
    takeProfitPct: 1e9, // no upside cap, per owner rules
    feeRate: 0.0025,
    slippageRate: 0.001,
    fastWindow: 14,
    trendWindow: 48,
    momentumWindow: 8,
    minMomentumPct: -1,
    atrWindow: 14,
    maxAtrPct: 1,
    minAtrPct: 0,
    volumeWindow: 24,
    minVolumeRatio: 0,
    confirmExitBars: 3,
    atrTrailMult: 0,
    partialTakeProfitPct: 0,
    higherTfBars: 0,
    minHoldBars: 0,
    minEdgeMultiple: 0,
    allowSidewaysEntries: true,
    allowBearEntries: false,
    allowVolatileEntries: true,
    intrabarExits: true,
    ...over,
  };
}

export type SegStats = { asset: Sym; stats: EngineStats };

export function runSegment(data: AssetData, seg: Segment, strategy: AssetStrategy, opts?: { useConsensus?: boolean }): EngineStats {
  const candles = data.candles.slice(0, seg.to);
  return evaluateImprovedPaper(candles, { ...strategy, asset: strategy.asset }, {
    useConsensus: opts?.useConsensus ?? false,
    learnOnline: false,
    tradeFrom: seg.from,
    featuresAt: (i) => data.features[i] ?? null,
  });
}

export type Pooled = {
  trades: number;
  wins: number;
  winRate: number | null;
  /** mean net pnl per trade, % of position, after fees+slippage */
  expectancyPct: number | null;
  avgWinPct: number | null;
  avgLossPct: number | null;
  profitFactor: number | null;
  /** mean across assets of compounded wallet return % at the configured exposure */
  meanReturnPct: number;
  worstAssetReturnPct: number;
  meanMaxDdPct: number;
  worstMaxDdPct: number;
  feesPaid: number;
  slippagePaid: number;
  exits: Record<string, number>;
  rejected: number;
};

export function pool(rows: SegStats[]): Pooled {
  const trades: EngineTrade[] = rows.flatMap((r) => r.stats.trades);
  const wins = trades.filter((t) => t.pnlPct > 0);
  const losses = trades.filter((t) => t.pnlPct <= 0);
  const gw = wins.reduce((s, t) => s + t.pnlPct, 0);
  const gl = Math.abs(losses.reduce((s, t) => s + t.pnlPct, 0));
  const exits: Record<string, number> = {};
  for (const t of trades) exits[t.exitReason] = (exits[t.exitReason] ?? 0) + 1;
  const rets = rows.map((r) => r.stats.returnPct);
  const dds = rows.map((r) => r.stats.maxDrawdownPct);
  return {
    trades: trades.length,
    wins: wins.length,
    winRate: trades.length ? (wins.length / trades.length) * 100 : null,
    expectancyPct: trades.length ? trades.reduce((s, t) => s + t.pnlPct, 0) / trades.length : null,
    avgWinPct: wins.length ? gw / wins.length : null,
    avgLossPct: losses.length ? -gl / losses.length : null,
    profitFactor: gl > 0 ? gw / gl : wins.length ? null : 0,
    meanReturnPct: rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0,
    worstAssetReturnPct: rets.length ? Math.min(...rets) : 0,
    meanMaxDdPct: dds.length ? dds.reduce((a, b) => a + b, 0) / dds.length : 0,
    worstMaxDdPct: dds.length ? Math.max(...dds) : 0,
    feesPaid: rows.reduce((s, r) => s + r.stats.feesPaid, 0),
    slippagePaid: rows.reduce((s, r) => s + r.stats.slippagePaid, 0),
    exits,
    rejected: rows.reduce((s, r) => s + r.stats.rejected, 0),
  };
}

export const f = (n: number | null | undefined, d = 2) => (n == null || !Number.isFinite(n) ? "  n/a" : n.toFixed(d));
