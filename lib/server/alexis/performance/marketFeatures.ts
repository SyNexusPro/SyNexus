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
  volumeRatio: number | null;
  trendSlopePct: number | null;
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

export function computeMarketFeatures(
  history: Candle[],
  opts: {
    fastWindow: number;
    trendWindow: number;
    momentumWindow: number;
    atrWindow: number;
    volumeWindow: number;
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

  let regime: Regime = "sideways";
  if (atrPct != null && atrPct > 0.06) {
    regime = "volatile";
  } else if (smaFast != null && smaTrend != null && smaTrend !== 0) {
    const spread = (smaFast - smaTrend) / smaTrend;
    if (spread > 0.01 && (trendSlopePct ?? 0) > 0.02) regime = "bull";
    else if (spread < -0.01 && (trendSlopePct ?? 0) < -0.02) regime = "bear";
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
    volumeRatio,
    trendSlopePct,
    regime,
    liquidityProxy,
    whaleProxy,
    lookAheadGuard: true,
  };
}
