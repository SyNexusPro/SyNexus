/**
 * Execution planning for the paper desk. Decides whether a trade can pay for itself, and how it would be sent.
 * It can only tighten: customer slippage, fee and size limits are ceilings, never targets. Nothing here signs or sends.
 */
import type { CustomerTradingRules } from "../riskEngine.js";
import type { RouteQuote } from "./routes.js";

export type ExecutionProfile = {
  /** Normal slippage tolerance, and the most the planner may use in fast markets. */
  toleranceBps: number; maxToleranceBps: number;
  /** Typical price movement between quote and landing, in percent. */
  latePct: number;
  minEdgeMultiple: number; maxPoolLossPct: number; maxTradesPerDay: number; mevProtect: boolean;
};

const BASE: ExecutionProfile = { toleranceBps: 30, maxToleranceBps: 50, latePct: 0.03, minEdgeMultiple: 3, maxPoolLossPct: 0.3, maxTradesPerDay: 4, mevProtect: true };
/** One profile per market. BTC and ETH are bridged tokens on Solana. Anything unlisted has no profile and is refused. */
export const EXECUTION_PROFILES: Readonly<Record<string, ExecutionProfile>> = {
  SOL: BASE,
  BTC: { ...BASE, toleranceBps: 20 },
  ETH: { ...BASE, toleranceBps: 30 },
  BONK: { ...BASE, toleranceBps: 50, latePct: 0.05, maxPoolLossPct: 0.5, maxTradesPerDay: 2 },
};

/** Only approved venues have a row. Other chains need their own before the planner will price them. */
export const APPROVED_VENUES: Readonly<Record<string, readonly string[]>> = { solana: ["jupiter"] };

export type CostBreakdown = {
  /** Pool fees and price impact together, as quoted for the full round trip. */
  poolPct: number; platformPct: number; networkPct: number; slippagePct: number; totalPct: number;
};

export type ExecutionPlan = {
  allow: boolean; reasons: string[]; route: RouteQuote | null; toleranceBps: number; priorityFeeSol: number; amountSol: number;
  cost: CostBreakdown | null; expectedGrossPct: number; expectedNetPct: number | null; mevProtected: boolean;
};

/** Every cost is counted once. Quoted loss already holds pool fees and impact, so those are not added again. */
export function roundTripCost(input: { poolLossPct: number; platformFeeBps: number; networkFeeSolPerSide: number; amountSol: number; latePct: number; volScale: number }): CostBreakdown {
  const poolPct = Math.max(0, input.poolLossPct);
  const platformPct = (2 * input.platformFeeBps) / 100;
  const networkPct = input.amountSol > 0 ? (200 * input.networkFeeSolPerSide) / input.amountSol : Infinity;
  const slippagePct = 2 * input.latePct * Math.max(1, input.volScale);
  return { poolPct, platformPct, networkPct, slippagePct, totalPct: poolPct + platformPct + networkPct + slippagePct };
}

/** Lowest expected total cost wins. Each extra hop is charged a small reliability penalty. */
export function chooseRoute(quotes: readonly RouteQuote[], hopPenaltyPct = 0.005): RouteQuote | null {
  return quotes.filter((q) => q.roundTripLossPct != null)
    .sort((a, b) => a.roundTripLossPct! + a.hops * hopPenaltyPct - b.roundTripLossPct! - b.hops * hopPenaltyPct)[0] ?? null;
}

/** The 75th percentile of recent fees, plus the base fee, never above the customer's cap. */
export function priorityFeeSol(recentMicroLamports: readonly number[], capSol: number, computeUnits = 200_000): number {
  const sorted = [...recentMicroLamports].filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  const p75 = sorted.length ? sorted[Math.floor((sorted.length - 1) * 0.75)]! : 0;
  return Math.min(Math.max(0, capSol), 0.000005 + (p75 * computeUnits) / 1e15);
}

export function planExecution(input: {
  asset: string; chain: string; venue: string; amountSol: number; quotes: readonly RouteQuote[]; expectedGrossPct: number;
  rules: Pick<CustomerTradingRules, "maxSlippageBps" | "maxNetworkPriorityFeeSol" | "maxTotalTradingFeesSol">;
  platformFeeBps: number; recentPriorityFees: readonly number[]; volScale: number; tradesToday: number; recentFailures: number;
  emergency?: boolean;
}): ExecutionPlan {
  const reasons: string[] = [];
  const profile = EXECUTION_PROFILES[input.asset];
  const vol = Number.isFinite(input.volScale) && input.volScale > 0 ? input.volScale : 1;
  // Fast markets and emergencies may use the profile's wider limit. The customer's limit always wins.
  const wanted = profile ? (input.emergency ? profile.maxToleranceBps : Math.min(profile.maxToleranceBps, Math.round(profile.toleranceBps * Math.max(1, vol)))) : 0;
  const toleranceBps = Math.min(wanted, input.rules.maxSlippageBps);
  const fee = priorityFeeSol(input.recentPriorityFees, input.rules.maxNetworkPriorityFeeSol);
  const route = chooseRoute(input.quotes);
  const base = { route, toleranceBps, priorityFeeSol: fee, expectedGrossPct: input.expectedGrossPct, mevProtected: profile?.mevProtect ?? false };
  if (!profile) reasons.push(`No execution profile exists for ${input.asset}.`);
  if (!APPROVED_VENUES[input.chain]?.includes(input.venue)) reasons.push(`${input.venue} on ${input.chain} is not an approved venue.`);
  if (!route) reasons.push("No route returned a complete round-trip quote.");
  if (!profile || !route) return { ...base, allow: false, reasons, amountSol: 0, cost: null, expectedNetPct: null };

  // Liquidity-aware size: if the pool charges more than the limit, shrink in proportion.
  const poolLoss = route.roundTripLossPct!;
  const amountSol = poolLoss > profile.maxPoolLossPct ? input.amountSol * (profile.maxPoolLossPct / poolLoss) : input.amountSol;
  const cost = roundTripCost({ poolLossPct: poolLoss, platformFeeBps: input.platformFeeBps, networkFeeSolPerSide: fee, amountSol, latePct: profile.latePct, volScale: vol });
  const expectedNetPct = input.expectedGrossPct - cost.totalPct;
  const feesSol = (amountSol * cost.platformPct) / 100 + 2 * fee;
  if (feesSol > input.rules.maxTotalTradingFeesSol) reasons.push(`Fees of ${feesSol.toFixed(5)} SOL exceed your limit of ${input.rules.maxTotalTradingFeesSol} SOL.`);
  // Leaving a position is about protection, so the profit and churn rules apply to entries only.
  if (!input.emergency) {
    if (amountSol < input.amountSol / 2) reasons.push("The pool is too thin for even half the intended size.");
    if (input.expectedGrossPct < profile.minEdgeMultiple * cost.totalPct) reasons.push(`Expected move ${input.expectedGrossPct.toFixed(2)}% is under ${profile.minEdgeMultiple}x the ${cost.totalPct.toFixed(2)}% round-trip cost.`);
    if (input.tradesToday >= profile.maxTradesPerDay) reasons.push(`${input.asset} already traded ${input.tradesToday} times today.`);
    if (input.recentFailures >= 3) reasons.push("Three orders in a row failed. New entries wait.");
  }
  return { ...base, allow: reasons.length === 0, reasons, amountSol, cost, expectedNetPct };
}
