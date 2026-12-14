/**
 * Market regime / volume / liquidity / momentum / volatility features
 * computed only from bars available at decision time (no look-ahead).
 */
import type { Candle } from "./strategies.js";

export type Regime = "bull" | "bear" | "sideways" | "volatile";

export type MarketFeatures = {
  close: number;
  smaFast: number | null;
  smaTrend: number | null;
  momentumPct: number | null;
  atrPct: number | null;
  atrAbs: number | null;
  volumeRatio: number | null;
  trendSlopePct: number | null;
  higherTfTrendOk: boolean | null;
  regime: Regime;
  liquidityProxy: number | null;
  whaleProxy: number | null;
  lookAheadGuard: true;
};

function sma(values: number[], period: number): number | null {
  if (!Number.isFinite(period) || period <= 0 || values.length < period) return null;
  let sum = 0;
  for (let i = values.length - period; i < values.length; i += 1) {
    const value = values[i];
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    sum += value;
  }
  const mean = sum / period;
  return Number.isFinite(mean) ? mean : null;
}

function atr(bars: Candle[], period: number): number | null {
  if (bars.length < period + 1) return null;
  let sum = 0;
  for (let i = bars.length - period; i < bars.length; i += 1) {
    const cur = bars[i]!;
    const prev = bars[i - 1]!;
    const tr = Math.max(cur.h - cur.l, Math.abs(cur.h - prev.c), Math.abs(cur.l - prev.c));
    if (!Number.isFinite(tr)) return null;
    sum += tr;
  }
  const mean = sum / period;
  return Number.isFinite(mean) ? mean : null;
}

/** Coarse higher-TF closes by sampling every N bars (e.g. 4 → synthetic 4h on 1h). */
function higherTfCloses(closes: number[], barsPerHt: number): number[] {
  if (barsPerHt <= 1) return closes;
  const out: number[] = [];
  for (let i = barsPerHt - 1; i < closes.length; i += barsPerHt) {
    out.push(closes[i]!);
  }
  // Include the latest close if the series does not land exactly on a bucket.
  if (closes.length > 0 && (closes.length % barsPerHt !== 0 || out.length === 0)) {
    const last = closes[closes.length - 1]!;
    if (out.length === 0 || out[out.length - 1] !== last) out.push(last);
  }
  return out;
}

export function computeMarketFeatures(
  history: Candle[],
  opts: {
    fastWindow: number;
    trendWindow: number;
    momentumWindow: number;
    atrWindow: number;
    volumeWindow: number;
    higherTfBars?: number;
  },
): MarketFeatures | null {
  if (history.length < 2) return null;
  const closes: number[] = [];
  for (const bar of history) {
    if (typeof bar.c !== "number" || !Number.isFinite(bar.c)) return null;
    closes.push(bar.c);
  }
  const close = closes[closes.length - 1]!;
  const smaFast = sma(closes, opts.fastWindow);
  const smaTrend = sma(closes, opts.trendWindow);
  const momWindow = Math.min(opts.momentumWindow, closes.length - 1);
  const momentumPct =
    momWindow > 0 ? (close - closes[closes.length - 1 - momWindow]!) / closes[closes.length - 1 - momWindow]! : null;

  const atrAbs = atr(history, opts.atrWindow);
  const atrPct = atrAbs != null && close > 0 ? atrAbs / close : null;

  let volumeRatio: number | null = null;
  const vols = history
    .map((b) => b.v)
    .filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0);
  if (vols.length >= opts.volumeWindow) {
    const recent = vols[vols.length - 1]!;
    const avg = vols.slice(-opts.volumeWindow).reduce((a, b) => a + b, 0) / opts.volumeWindow;
    volumeRatio = avg > 0 ? recent / avg : null;
  }

  let trendSlopePct: number | null = null;
  if (closes.length >= opts.trendWindow) {
    const older = closes[closes.length - opts.trendWindow]!;
    trendSlopePct = older > 0 ? (close - older) / older : null;
  }

  // Relative ATR vs recent history so "volatile" actually fires on hourly crypto
  // (absolute atrPct > 6% almost never happens on 1h SOL/BTC/ETH).
  const atrSeries: number[] = [];
  const lookback = Math.min(history.length, Math.max(opts.atrWindow * 4, 60));
  const start = Math.max(opts.atrWindow + 1, history.length - lookback);
  for (let end = start; end <= history.length; end += 1) {
    const slice = history.slice(0, end);
    const a = atr(slice, opts.atrWindow);
    const c = slice[slice.length - 1]!.c;
    if (a != null && c > 0) atrSeries.push(a / c);
  }
  const sorted = [...atrSeries].sort((a, b) => a - b);
  const p75 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.75))]! : 0.02;
  const p90 = sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.9))]! : 0.03;

  let higherTfTrendOk: boolean | null = null;
  const htBars = opts.higherTfBars ?? 0;
  if (htBars > 1) {
    const ht = higherTfCloses(closes, htBars);
    const htFast = sma(ht, Math.max(3, Math.ceil(opts.fastWindow / htBars)));
    const htTrend = sma(ht, Math.max(5, Math.ceil(opts.trendWindow / htBars)));
    if (htFast != null && htTrend != null) {
      higherTfTrendOk = htFast >= htTrend && ht[ht.length - 1]! >= htTrend;
    }
  }

  let regime: Regime = "sideways";
  const slopeAbs = Math.abs(trendSlopePct ?? 0);
  // Volatile = extreme relative ATR (top decile) or high ATR with flat trend (chop).
  // Keep threshold high enough that hourly SOL/BTC still trade; absolute 6% never fired.
  const elevatedVol =
    atrPct != null &&
    (atrPct >= Math.max(0.028, p90 * 1.05) ||
      (atrPct >= Math.max(0.024, p75 * 1.15) && slopeAbs < 0.008));

  if (elevatedVol) {
    regime = "volatile";
  } else if (smaFast != null && smaTrend != null && smaTrend !== 0) {
    const spread = (smaFast - smaTrend) / smaTrend;
    if (spread > 0.008 && (trendSlopePct ?? 0) > 0.015) regime = "bull";
    else if (spread < -0.008 && (trendSlopePct ?? 0) < -0.015) regime = "bear";
    else regime = "sideways";
  }

  // Liquidity / whale proxies from available candle volume only (no paid APIs).
  const liquidityProxy = volumeRatio;
  const whaleProxy =
    volumeRatio != null && momentumPct != null
      ? volumeRatio * (1 + Math.max(0, momentumPct) * 10)
      : null;

  return {
    close,
    smaFast,
    smaTrend,
    momentumPct,
    atrPct,
    atrAbs,
    volumeRatio,
    trendSlopePct,
    higherTfTrendOk,
    regime,
    liquidityProxy,
    whaleProxy,
    lookAheadGuard: true,
  };
}
