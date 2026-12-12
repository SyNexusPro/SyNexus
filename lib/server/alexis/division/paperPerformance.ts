/**
 * Historical and forward paper measurements.
 * Trading results are separate from software-test success.
 */
import { evaluatePaperRisk, type PaperRiskStats } from "../paperRisk.js";

export type MarketRegime = "bullish" | "bearish" | "sideways" | "volatile";

export type RegimeMeasurement = PaperRiskStats & {
  regime: MarketRegime;
  samples: number;
  riskAdjustedReturn: number | null;
  executionAccuracyPct: number | null;
};

export function classifyRegime(prices: number[]): MarketRegime {
  if (prices.length < 2) return "sideways";
  const first = prices[0];
  const last = prices[prices.length - 1];
  const change = first > 0 ? (last - first) / first : 0;
  const returns: number[] = [];
  for (let i = 1; i < prices.length; i += 1) {
    if (prices[i - 1] > 0) returns.push((prices[i] - prices[i - 1]) / prices[i - 1]);
  }
  const mean = returns.reduce((sum, value) => sum + value, 0) / Math.max(returns.length, 1);
  const variance = returns.reduce((sum, value) => sum + (value - mean) ** 2, 0) / Math.max(returns.length, 1);
  const volatility = Math.sqrt(variance);
  if (volatility >= 0.04) return "volatile";
  if (change >= 0.05) return "bullish";
  if (change <= -0.05) return "bearish";
  return "sideways";
}

export function measurePaperWindow(prices: number[], regime = classifyRegime(prices)): RegimeMeasurement {
  const stats = evaluatePaperRisk(prices);
  const riskAdjustedReturn =
    stats.maxDrawdownPct > 0 ? Number((stats.returnPct / stats.maxDrawdownPct).toFixed(3)) : stats.returnPct === 0 ? 0 : null;
  const executionAccuracyPct = stats.trades + stats.rejectedEntries > 0
    ? Number((((stats.trades) / (stats.trades + stats.rejectedEntries)) * 100).toFixed(2))
    : null;
  return {
    ...stats,
    regime,
    samples: prices.length,
    riskAdjustedReturn,
    executionAccuracyPct,
  };
}

export function measureRegimes(prices: number[], window = 60): Record<MarketRegime, RegimeMeasurement[]> {
  const grouped: Record<MarketRegime, RegimeMeasurement[]> = {
    bullish: [],
    bearish: [],
    sideways: [],
    volatile: [],
  };
  for (let start = 0; start + window <= prices.length; start += window) {
    const slice = prices.slice(start, start + window);
    const regime = classifyRegime(slice);
    grouped[regime].push(measurePaperWindow(slice, regime));
  }
  return grouped;
}

export function measureForwardPaper(prices: number[], holdoutFraction = 0.3) {
  const cut = Math.max(31, Math.floor(prices.length * (1 - holdoutFraction)));
  const historical = prices.slice(0, cut);
  const forward = prices.slice(Math.max(0, cut - 30));
  return {
    historical: measurePaperWindow(historical),
    forward: measurePaperWindow(forward),
    historicalSamples: historical.length,
    forwardSamples: forward.length,
    note: "Forward measurement uses the later segment. Decisions still use only earlier prices inside that segment.",
  };
}

export function summarizeRegime(rows: RegimeMeasurement[]) {
  const trades = rows.reduce((sum, row) => sum + row.trades, 0);
  const wins = rows.reduce((sum, row) => sum + row.wins, 0);
  const returnPct = rows.reduce((sum, row) => sum + row.returnPct, 0);
  const maxDrawdownPct = rows.reduce((max, row) => Math.max(max, row.maxDrawdownPct), 0);
  const feesPaid = rows.reduce((sum, row) => sum + row.feesPaid, 0);
  return {
    windows: rows.length,
    trades,
    wins,
    winRate: trades ? Number(((wins / trades) * 100).toFixed(2)) : null,
    netReturnPctSum: Number(returnPct.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    feesPaid: Number(feesPaid.toFixed(6)),
  };
}
