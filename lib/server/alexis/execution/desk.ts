/** Connects the execution planner to the paper desk. Paper only: a fill here is a simulated fill. */
import type { CustomerTradingRules } from "../riskEngine.js";
import { APPROVED_VENUES, EXECUTION_PROFILES, planExecution, type ExecutionPlan } from "./plan.js";
import { quoteRoundTrip } from "./routes.js";
import { simulateFill, type FillSettings } from "./simulate.js";

/** What a non-paying member is charged per side. Used for every paper trade, so no result depends on a paid plan. */
export const PAPER_PLATFORM_FEE_BPS = 10;
/** Assumed, not measured. */
const DROP_RATE = 0.05;

export type PositionExecution = { settings: FillSettings; volScale: number; expectedCostPct: number; entryFeesPct: number; entrySlippagePct: number; entryPoolPct: number; failedOrders: number; route: string };
export type ExecutionResult = { feesPct: number; slippagePct: number; poolPct: number; totalPct: number; failedOrders: number };

const failuresInARow = new Map<string, number>();
const totals = { planned: 0, rejected: 0, failedOrders: 0, abandoned: 0 };
export function executionTotals() {
  return { ...totals };
}
export function resetExecutionDeskForTests(): void {
  failuresInARow.clear();
  Object.assign(totals, { planned: 0, rejected: 0, failedOrders: 0, abandoned: 0 });
}

export async function recentPriorityFees(env: Record<string, string | undefined>, fetchImpl: typeof fetch = fetch): Promise<number[]> {
  const key = env.HELIUS_API_KEY?.trim();
  const res = await fetchImpl(key ? `https://mainnet.helius-rpc.com/?api-key=${key}` : "https://api.mainnet-beta.solana.com", {
    method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8_000),
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getRecentPrioritizationFees", params: [["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4"]] }),
  });
  if (!res.ok) throw new Error(`priority fees returned ${res.status}`);
  const body = (await res.json()) as { result?: { prioritizationFee?: number }[] };
  return (body.result ?? []).map((r) => Number(r.prioritizationFee)).filter(Number.isFinite);
}

/** Prices, checks and simulates an entry. Returns null execution with a reason when the desk should not trade. */
export async function planDeskEntry(input: {
  asset: string; mint: string; amountSol: number; solPriceUsd: number; expectedGrossPct: number; volScale: number; tradesToday: number;
  rules: CustomerTradingRules; env: Record<string, string | undefined>; random?: () => number;
}): Promise<{ plan: ExecutionPlan | null; execution: PositionExecution | null; reason: string }> {
  const profile = EXECUTION_PROFILES[input.asset];
  if (!profile) return { plan: null, execution: null, reason: `no execution profile for ${input.asset}` };
  totals.planned += 1;
  let fees: number[];
  try {
    fees = await recentPriorityFees(input.env);
  } catch {
    totals.rejected += 1;
    return { plan: null, execution: null, reason: "network fees could not be measured" };
  }
  const quotes = await quoteRoundTrip(input.mint, Math.max(1, input.amountSol * input.solPriceUsd), undefined, undefined, input.env);
  const plan = planExecution({
    asset: input.asset, chain: "solana", venue: APPROVED_VENUES.solana![0]!, amountSol: input.amountSol, quotes, expectedGrossPct: input.expectedGrossPct, rules: input.rules,
    platformFeeBps: PAPER_PLATFORM_FEE_BPS, recentPriorityFees: fees, volScale: input.volScale, tradesToday: input.tradesToday, recentFailures: failuresInARow.get(input.asset) ?? 0,
  });
  if (!plan.allow || !plan.cost) {
    totals.rejected += 1;
    // A pause lasts for one planned trade, then one new attempt is allowed.
    if ((failuresInARow.get(input.asset) ?? 0) >= 3) failuresInARow.set(input.asset, 2);
    return { plan, execution: null, reason: plan.reasons.join(" ") };
  }
  const settings: FillSettings = {
    toleranceBps: plan.toleranceBps, maxToleranceBps: Math.min(profile.maxToleranceBps, input.rules.maxSlippageBps), poolLossPct: Math.max(0, plan.route!.roundTripLossPct!),
    platformFeeBps: PAPER_PLATFORM_FEE_BPS, networkPct: plan.cost.networkPct / 2, latePct: profile.latePct, dropRate: DROP_RATE,
  };
  const fill = simulateFill("entry", settings, input.volScale, input.random ?? Math.random);
  totals.failedOrders += fill.failed;
  if (!fill.filled) {
    totals.abandoned += 1;
    failuresInARow.set(input.asset, (failuresInARow.get(input.asset) ?? 0) + 1);
    return { plan, execution: null, reason: "simulated order failed three times, so the entry was dropped" };
  }
  failuresInARow.set(input.asset, 0);
  return {
    plan, reason: "ok",
    execution: { settings, volScale: input.volScale, expectedCostPct: plan.cost.totalPct, entryFeesPct: fill.feesPct, entrySlippagePct: fill.slippagePct, entryPoolPct: fill.poolPct, failedOrders: fill.failed, route: `${plan.route!.route}: ${plan.route!.venues.join(" + ")}` },
  };
}

/** The exit side. A protective exit always completes in paper; what it cost is recorded. */
export function settleDeskExit(e: PositionExecution, random: () => number = Math.random): ExecutionResult {
  const fill = simulateFill("exit", e.settings, e.volScale, random);
  totals.failedOrders += fill.failed;
  const feesPct = e.entryFeesPct + fill.feesPct, slippagePct = e.entrySlippagePct + fill.slippagePct;
  const poolPct = e.entryPoolPct + (fill.filled ? fill.poolPct : e.entryPoolPct);
  return { feesPct, slippagePct, poolPct, totalPct: feesPct + slippagePct + poolPct, failedOrders: e.failedOrders + fill.failed };
}
