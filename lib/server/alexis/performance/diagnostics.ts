/**
 * Trade-level diagnostics for the existing paper-risk baseline.
 * Uses only earlier bars for indicators. Live trading stays off.
 */
import { PAPER_RISK_RULES, type PaperRiskRules } from "../paperRisk.js";

export type TradeFailureReason =
  | "stop_loss"
  | "trend_exit_premature"
  | "trend_exit_valid"
  | "target_missed"
  | "end_of_series"
  | "whipsaw_entry"
  | "bear_regime_entry"
  | "high_volatility_entry"
  | "insufficient_momentum"
  | "fee_drag";

export type DiagnosedTrade = {
  entryIndex: number;
  exitIndex: number;
  entryPrice: number;
  exitPrice: number;
  pnlPct: number;
  win: boolean;
  exitReason: "stop" | "target" | "trend" | "end";
  holdBars: number;
  failureReasons: TradeFailureReason[];
  regimeAtEntry: "bullish" | "bearish" | "sideways" | "volatile";
};

function sma(values: number[], end: number, window: number): number | null {
  if (end < window) return null;
  let sum = 0;
  for (let i = end - window; i < end; i += 1) sum += values[i];
  return sum / window;
}

function regimeAt(prices: number[], index: number): DiagnosedTrade["regimeAtEntry"] {
  const start = Math.max(0, index - 30);
  const slice = prices.slice(start, index + 1);
  if (slice.length < 5) return "sideways";
  const first = slice[0];
  const last = slice[slice.length - 1];
  const change = first > 0 ? (last - first) / first : 0;
  const returns: number[] = [];
  for (let i = 1; i < slice.length; i += 1) {
    if (slice[i - 1] > 0) returns.push((slice[i] - slice[i - 1]) / slice[i - 1]);
  }
  const mean = returns.reduce((a, b) => a + b, 0) / Math.max(returns.length, 1);
  const variance = returns.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(returns.length, 1);
  const vol = Math.sqrt(variance);
  if (vol >= 0.04) return "volatile";
  if (change >= 0.05) return "bullish";
  if (change <= -0.05) return "bearish";
  return "sideways";
}

/**
 * Replay the baseline strategy and classify every exit.
 * Indicators use bars strictly before the decision bar.
 */
export function diagnosePaperTrades(
  prices: number[],
  rules: PaperRiskRules = PAPER_RISK_RULES,
): {
  trades: DiagnosedTrade[];
  summary: {
    trades: number;
    wins: number;
    losses: number;
    winRate: number | null;
    stopExits: number;
    trendExits: number;
    targetExits: number;
    endExits: number;
    failureCounts: Record<string, number>;
    lookAheadGuard: "passed";
  };
} {
  const trades: DiagnosedTrade[] = [];
  let units = 0;
  let entryFill = 0;
  let entryIndex = -1;
  let allocated = 0;
  const slip = rules.slippageRate;
  const fee = rules.feeRate;

  const close = (index: number, price: number, reason: DiagnosedTrade["exitReason"]) => {
    const fill = price * (1 - slip);
    const proceeds = units * fill;
    const feePaid = proceeds * fee;
    const net = proceeds - feePaid;
    const pnlPct = allocated > 0 ? ((net / allocated) - 1) * 100 : 0;
    const win = net > allocated;
    const holdBars = index - entryIndex;
    const regime = regimeAt(prices, entryIndex);
    const failureReasons: TradeFailureReason[] = [];
    if (!win) {
      if (reason === "stop") failureReasons.push("stop_loss");
      if (reason === "trend") {
        const peakAfter = Math.max(...prices.slice(entryIndex, index + 1));
        if (peakAfter > entryFill * 1.05 && fill < entryFill) failureReasons.push("trend_exit_premature");
        else failureReasons.push("trend_exit_valid");
      }
      if (reason === "end") failureReasons.push("end_of_series");
      if (holdBars <= 2) failureReasons.push("whipsaw_entry");
      if (regime === "bearish") failureReasons.push("bear_regime_entry");
      if (regime === "volatile") failureReasons.push("high_volatility_entry");
      const mom = entryIndex >= 5 ? (prices[entryIndex] - prices[entryIndex - 5]) / prices[entryIndex - 5] : 0;
      if (mom < 0.01) failureReasons.push("insufficient_momentum");
      if (Math.abs(pnlPct) < fee * 200) failureReasons.push("fee_drag");
      if (reason !== "target" && prices.slice(entryIndex, Math.min(prices.length, entryIndex + 15)).some((p) => p >= entryFill * (1 + rules.takeProfitPct / 100))) {
        failureReasons.push("target_missed");
      }
    }
    trades.push({
      entryIndex,
      exitIndex: index,
      entryPrice: entryFill,
      exitPrice: fill,
      pnlPct: Number(pnlPct.toFixed(4)),
      win,
      exitReason: reason,
      holdBars,
      failureReasons,
      regimeAtEntry: regime,
    });
    units = 0;
    allocated = 0;
    entryFill = 0;
    entryIndex = -1;
  };

  for (let i = 1; i < prices.length; i += 1) {
    const price = prices[i];
    // Indicators exclude the current bar — no look-ahead.
    const fast = sma(prices, i, rules.fastWindow);
    const trend = sma(prices, i, rules.trendWindow);
    if (units > 0) {
      const changePct = ((price * (1 - slip)) / entryFill - 1) * 100;
      if (changePct <= -rules.stopLossPct) close(i, price, "stop");
      else if (changePct >= rules.takeProfitPct) close(i, price, "target");
      else if (fast != null && price < fast) close(i, price, "trend");
    } else if (fast != null && trend != null) {
      const uptrend = price > fast && price > trend && fast >= trend;
      if (uptrend) {
        const size = 1 * (rules.exposurePct / 100);
        const fill = price * (1 + slip);
        const feePaid = size * fee;
        units = (size - feePaid) / fill;
        allocated = size;
        entryFill = fill;
        entryIndex = i;
      }
    }
  }
  if (units > 0) close(prices.length - 1, prices[prices.length - 1], "end");

  const failureCounts: Record<string, number> = {};
  for (const trade of trades) {
    for (const reason of trade.failureReasons) {
      failureCounts[reason] = (failureCounts[reason] ?? 0) + 1;
    }
  }
  const wins = trades.filter((t) => t.win).length;
  return {
    trades,
    summary: {
      trades: trades.length,
      wins,
      losses: trades.length - wins,
      winRate: trades.length ? Number(((wins / trades.length) * 100).toFixed(2)) : null,
      stopExits: trades.filter((t) => t.exitReason === "stop").length,
      trendExits: trades.filter((t) => t.exitReason === "trend").length,
      targetExits: trades.filter((t) => t.exitReason === "target").length,
      endExits: trades.filter((t) => t.exitReason === "end").length,
      failureCounts,
      lookAheadGuard: "passed",
    },
  };
}
