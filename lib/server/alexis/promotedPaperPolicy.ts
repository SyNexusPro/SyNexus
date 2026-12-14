/**
 * Wire walk-forward-promoted candidates into the paper desk.
 * Live trading stays hard-off.
 * Latest promote set: SOL + ETH (BTC research-only until promote=true).
 */
import { CANDIDATE_STRATEGIES, type AssetId, type AssetStrategy } from "./performance/strategies.js";
import type { CustomerTradingRules } from "./riskEngine.js";

/** Native SOL wrapped mint — treated as the SOL paper product. */
export const SOL_NATIVE_MINT = "So11111111111111111111111111111111111111112";

/**
 * Exact product labels for non-mint desk overlays (no substring matching on base58).
 */
const EXACT_TICKERS: Record<string, AssetId> = {
  SOL: "SOL",
  BTC: "BTC",
  ETH: "ETH",
  "BTC-USD": "BTC",
  "ETH-USD": "ETH",
  "SOL-USD": "SOL",
};

/**
 * Assets authorized for desk overlay after independent OOS promotion.
 * Keep in sync with docs/testing-reports/titan-alexis-performance-20261211/PERFORMANCE_MEASUREMENTS.json
 */
export const PROMOTED_PAPER_ASSETS: ReadonlySet<AssetId> = new Set(["SOL", "ETH"]);

export type PromotedPaperOverlay = {
  asset: AssetId;
  strategyVersion: string;
  strategy: AssetStrategy;
  applied: true;
  note: string;
};

export function resolvePaperAsset(mint: string): AssetId | null {
  const m = mint.trim();
  if (!m) return null;
  if (m === SOL_NATIVE_MINT) return "SOL";
  const upper = m.toUpperCase();
  return EXACT_TICKERS[upper] ?? null;
}

export function getPromotedPaperOverlay(mint: string): PromotedPaperOverlay | null {
  const asset = resolvePaperAsset(mint);
  if (!asset || !PROMOTED_PAPER_ASSETS.has(asset)) return null;
  const strategy = CANDIDATE_STRATEGIES[asset];
  return {
    asset,
    strategyVersion: strategy.version,
    strategy,
    applied: true,
    note: `Promoted paper overlay ${strategy.version} (walk-forward OOS). Live execution remains hard-off.`,
  };
}

/**
 * Tighten customer paper rules to the promoted candidate (never raise risk).
 * Caps exposure / per-trade size and adopts candidate stop/TP when tighter.
 */
export function applyPromotedPaperRules(
  rules: CustomerTradingRules,
  mint: string,
  walletSol: number,
  proposedAmountSol: number,
): {
  rules: CustomerTradingRules;
  amountSol: number;
  overlay: PromotedPaperOverlay | null;
} {
  const overlay = getPromotedPaperOverlay(mint);
  if (!overlay) {
    return { rules, amountSol: proposedAmountSol, overlay: null };
  }
  const s = overlay.strategy;
  const exposureCapSol = Math.max(0, walletSol * (s.exposurePct / 100));
  const next: CustomerTradingRules = {
    ...rules,
    maxCapitalAllocationPct: Math.min(rules.maxCapitalAllocationPct, s.exposurePct),
    maxInvestmentPerTradeSol: Math.min(rules.maxInvestmentPerTradeSol, exposureCapSol || rules.maxInvestmentPerTradeSol),
    stopLossPct: Math.min(rules.stopLossPct, s.stopLossPct),
    takeProfitPct: Math.min(rules.takeProfitPct, s.takeProfitPct),
    maxSlippageBps: Math.min(rules.maxSlippageBps, Math.round(s.slippageRate * 10_000)),
  };
  const amountSol = Math.min(proposedAmountSol, next.maxInvestmentPerTradeSol, exposureCapSol || proposedAmountSol);
  return { rules: next, amountSol, overlay };
}
