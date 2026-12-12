/**
 * Paper-only risk controls for Alexis historical evaluation.
 * Live trading stays disabled. These rules do not place orders.
 */
import { DEFAULT_CUSTOMER_RULES, OWNER_DEFAULT_EXPOSURE_PCT } from "./riskEngine.js";

export type PaperRiskRules = {
  exposurePct: number;
  stopLossPct: number;
  takeProfitPct: number;
  feeRate: number;
  slippageRate: number;
  maxSlippageBps: number;
  trendWindow: number;
  fastWindow: number;
};

export const PAPER_RISK_RULES: PaperRiskRules = {
  exposurePct: OWNER_DEFAULT_EXPOSURE_PCT,
  stopLossPct: DEFAULT_CUSTOMER_RULES.stopLossPct,
  takeProfitPct: DEFAULT_CUSTOMER_RULES.takeProfitPct,
  feeRate: 0.0025,
  slippageRate: 0.001,
  maxSlippageBps: DEFAULT_CUSTOMER_RULES.maxSlippageBps,
  trendWindow: 30,
  fastWindow: 15,
};

export type PaperRiskStats = {
  trades: number;
  wins: number;
  winRate: number | null;
  returnPct: number;
  maxDrawdownPct: number;
  endingEquity: number;
  rejectedEntries: number;
  stopExits: number;
  feesPaid: number;
  slippagePaid: number;
};

function sma(values: number[], end: number, window: number): number | null {
  if (end < window) return null;
  let sum = 0;
  for (let i = end - window; i < end; i += 1) sum += values[i];
  return sum / window;
}

/**
 * Chronological paper evaluation.
 * Decisions use only prices before the current bar.
 * Position size is capped at the default 10% exposure.
 * Entries require price above both the fast and trend averages.
 * Exits use stop loss, take profit, or a close back below the fast average.
 */
export function evaluatePaperRisk(prices: number[], rules: PaperRiskRules = PAPER_RISK_RULES): PaperRiskStats {
  let cash = 1;
  let units = 0;
  let entryFill = 0;
  let allocated = 0;
  let trades = 0;
  let wins = 0;
  let rejectedEntries = 0;
  let stopExits = 0;
  let feesPaid = 0;
  let slippagePaid = 0;
  let peak = 1;
  let maxDd = 0;
  const slipBps = Math.round(rules.slippageRate * 10_000);

  const close = (price: number, reason: "stop" | "target" | "trend" | "end") => {
    const fill = price * (1 - rules.slippageRate);
    const proceeds = units * fill;
    const fee = proceeds * rules.feeRate;
    cash += proceeds - fee;
    feesPaid += fee;
    slippagePaid += units * price * rules.slippageRate;
    trades += 1;
    if (cash > 1 || proceeds - fee > allocated) {
      /* win is measured against the capital committed to this trade */
    }
    if (proceeds - fee > allocated) wins += 1;
    if (reason === "stop") stopExits += 1;
    units = 0;
    allocated = 0;
    entryFill = 0;
  };

  for (let i = 1; i < prices.length; i += 1) {
    const price = prices[i];
    const fast = sma(prices, i, rules.fastWindow);
    const trend = sma(prices, i, rules.trendWindow);
    if (units > 0) {
      const changePct = ((price * (1 - rules.slippageRate)) / entryFill - 1) * 100;
      if (changePct <= -rules.stopLossPct) close(price, "stop");
      else if (changePct >= rules.takeProfitPct) close(price, "target");
      else if (fast != null && price < fast) close(price, "trend");
    } else if (fast != null && trend != null) {
      const uptrend = price > fast && price > trend && fast >= trend;
      if (!uptrend) {
        rejectedEntries += 1;
      } else if (slipBps > rules.maxSlippageBps) {
        rejectedEntries += 1;
      } else {
        const equity = cash;
        const size = equity * (rules.exposurePct / 100);
        if (size <= 0 || size > cash) {
          rejectedEntries += 1;
        } else {
          const fill = price * (1 + rules.slippageRate);
          const fee = size * rules.feeRate;
          units = (size - fee) / fill;
          cash -= size;
          allocated = size;
          entryFill = fill;
          feesPaid += fee;
          slippagePaid += (size - fee) * rules.slippageRate;
        }
      }
    }
    const equity = cash + units * price;
    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, peak > 0 ? (peak - equity) / peak : 0);
  }
  if (units > 0) close(prices[prices.length - 1], "end");

  return {
    trades,
    wins,
    winRate: trades ? Number(((wins / trades) * 100).toFixed(2)) : null,
    returnPct: Number(((cash - 1) * 100).toFixed(2)),
    maxDrawdownPct: Number((maxDd * 100).toFixed(2)),
    endingEquity: Number(cash.toFixed(6)),
    rejectedEntries,
    stopExits,
    feesPaid: Number(feesPaid.toFixed(6)),
    slippagePaid: Number(slippagePaid.toFixed(6)),
  };
}
