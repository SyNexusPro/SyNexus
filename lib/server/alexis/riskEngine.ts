/**
 * Deterministic customer risk engine — runs before any order path.
 * Preserves Alexus HARD_MAX_EXPOSURE_PCT = 50 unless owner raises system policy.
 * Never overrides customer limits upward without explicit authorization.
 */
export const HARD_MAX_EXPOSURE_PCT = 50;
export const OWNER_DEFAULT_EXPOSURE_PCT = 10;
export const EXPOSURE_ALERT_PCT = 45;

export type CustomerTradingRules = {
  /** Absolute SOL budget Alexis may use for this customer. */
  maxCapitalAllocationSol: number;
  /** Soft share of disclosed wallet balance; hard-capped at 50%. */
  maxCapitalAllocationPct: number;
  maxInvestmentPerTradeSol: number;
  maxSlippageBps: number;
  maxNetworkPriorityFeeSol: number;
  maxTotalTradingFeesSol: number;
  stopLossPct: number;
  takeProfitPct: number;
  dailyLossLimitSol: number;
  weeklyLossLimitSol: number;
  maxSimultaneousPositions: number;
  approvedMints: string[];
  approvedPlatforms: string[];
  minLiquidityUsd: number;
  copyTradingEnabled: boolean;
  copyWallets: string[];
  requireManualApproval: boolean;
  /** UTC hour window or null = always. */
  tradingScheduleUtcHours: { startHour: number; endHour: number } | null;
  emergencyStop: boolean;
};

export type RiskEvaluationInput = {
  rules: CustomerTradingRules;
  walletSol: number;
  openNotionalSol: number;
  openPositions: number;
  realizedPnlDaySol: number;
  realizedPnlWeekSol: number;
  proposedSide: "buy" | "sell";
  proposedMint: string;
  proposedAmountSol: number;
  estimatedSlippageBps: number;
  estimatedNetworkFeeSol: number;
  estimatedTradingFeeSol: number;
  estimatedLiquidityUsd: number | null;
  platformId: string;
  isCopyTrade?: boolean;
  now?: Date;
  /** Owner system-wide raise of exposure policy (still ≤ 50%). */
  ownerExposureRaiseApproved?: boolean;
  ownerExposurePct?: number;
};

export type RiskEvaluation = {
  allowed: boolean;
  reasons: string[];
  skippedTradeExplanation: string | null;
  effectiveExposurePct: number;
  capitalCeilingSol: number;
};

export const DEFAULT_CUSTOMER_RULES: CustomerTradingRules = {
  maxCapitalAllocationSol: 1,
  maxCapitalAllocationPct: OWNER_DEFAULT_EXPOSURE_PCT,
  maxInvestmentPerTradeSol: 0.5,
  maxSlippageBps: 50,
  maxNetworkPriorityFeeSol: 0.01,
  maxTotalTradingFeesSol: 0.05,
  stopLossPct: 12,
  takeProfitPct: 25,
  dailyLossLimitSol: 0.25,
  weeklyLossLimitSol: 0.75,
  maxSimultaneousPositions: 3,
  approvedMints: [],
  approvedPlatforms: ["jupiter", "simulate"],
  minLiquidityUsd: 25_000,
  copyTradingEnabled: false,
  copyWallets: [],
  requireManualApproval: true,
  tradingScheduleUtcHours: null,
  emergencyStop: false,
};

export function clampCustomerRules(
  input: Partial<CustomerTradingRules> | undefined,
  opts?: { ownerExposureRaiseApproved?: boolean; ownerExposurePct?: number },
): CustomerTradingRules {
  const base = { ...DEFAULT_CUSTOMER_RULES, ...(input ?? {}) };
  const raise = Boolean(opts?.ownerExposureRaiseApproved);
  const ownerPct = raise
    ? Math.min(HARD_MAX_EXPOSURE_PCT, Math.max(0.1, Number(opts?.ownerExposurePct) || OWNER_DEFAULT_EXPOSURE_PCT))
    : OWNER_DEFAULT_EXPOSURE_PCT;

  let pct = Number(base.maxCapitalAllocationPct);
  if (!Number.isFinite(pct)) pct = OWNER_DEFAULT_EXPOSURE_PCT;
  pct = Math.max(0.1, Math.min(HARD_MAX_EXPOSURE_PCT, pct));
  if (pct > ownerPct && !raise) pct = ownerPct;
  base.maxCapitalAllocationPct = pct;

  base.maxCapitalAllocationSol = Math.max(0.01, Math.min(10_000, Number(base.maxCapitalAllocationSol) || 1));
  base.maxInvestmentPerTradeSol = Math.max(
    0.001,
    Math.min(base.maxCapitalAllocationSol, Number(base.maxInvestmentPerTradeSol) || 0.5),
  );
  base.maxSlippageBps = Math.max(1, Math.min(500, Math.floor(Number(base.maxSlippageBps) || 50)));
  base.maxNetworkPriorityFeeSol = Math.max(0, Math.min(1, Number(base.maxNetworkPriorityFeeSol) || 0.01));
  base.maxTotalTradingFeesSol = Math.max(0, Math.min(5, Number(base.maxTotalTradingFeesSol) || 0.05));
  base.stopLossPct = Math.max(1, Math.min(80, Number(base.stopLossPct) || 12));
  base.takeProfitPct = Math.max(1, Math.min(500, Number(base.takeProfitPct) || 25));
  base.dailyLossLimitSol = Math.max(0.01, Math.min(base.maxCapitalAllocationSol, Number(base.dailyLossLimitSol) || 0.25));
  base.weeklyLossLimitSol = Math.max(
    base.dailyLossLimitSol,
    Math.min(base.maxCapitalAllocationSol * 3, Number(base.weeklyLossLimitSol) || 0.75),
  );
  base.maxSimultaneousPositions = Math.max(1, Math.min(20, Math.floor(Number(base.maxSimultaneousPositions) || 3)));
  base.minLiquidityUsd = Math.max(0, Number(base.minLiquidityUsd) || 25_000);
  base.approvedMints = Array.isArray(base.approvedMints)
    ? base.approvedMints.map(String).filter(Boolean).slice(0, 200)
    : [];
  base.approvedPlatforms = Array.isArray(base.approvedPlatforms)
    ? base.approvedPlatforms.map(String).filter(Boolean).slice(0, 20)
    : ["jupiter", "simulate"];
  base.copyWallets = Array.isArray(base.copyWallets)
    ? base.copyWallets.map(String).filter(Boolean).slice(0, 25)
    : [];
  base.copyTradingEnabled = Boolean(base.copyTradingEnabled) && base.copyWallets.length > 0;
  base.requireManualApproval = base.requireManualApproval !== false;
  base.emergencyStop = Boolean(base.emergencyStop);
  if (base.tradingScheduleUtcHours) {
    const startHour = Math.max(0, Math.min(23, Math.floor(base.tradingScheduleUtcHours.startHour)));
    const endHour = Math.max(0, Math.min(23, Math.floor(base.tradingScheduleUtcHours.endHour)));
    base.tradingScheduleUtcHours = { startHour, endHour };
  } else {
    base.tradingScheduleUtcHours = null;
  }
  return base;
}

export function evaluateTradeRisk(input: RiskEvaluationInput): RiskEvaluation {
  const rules = clampCustomerRules(input.rules, {
    ownerExposureRaiseApproved: input.ownerExposureRaiseApproved,
    ownerExposurePct: input.ownerExposurePct,
  });
  const reasons: string[] = [];
  const now = input.now ?? new Date();

  const spendable = Math.max(0, input.walletSol);
  const halfWallet = spendable * (HARD_MAX_EXPOSURE_PCT / 100);
  const pctCeiling = spendable * (rules.maxCapitalAllocationPct / 100);
  const capitalCeilingSol = Math.min(rules.maxCapitalAllocationSol, halfWallet, pctCeiling);

  if (rules.emergencyStop) reasons.push("Emergency stop is active.");
  if (input.proposedSide === "buy" && input.openPositions >= rules.maxSimultaneousPositions) {
    reasons.push("Maximum simultaneous positions reached.");
  }
  if (input.proposedAmountSol > rules.maxInvestmentPerTradeSol) {
    reasons.push("Amount exceeds max investment per trade.");
  }
  if (input.proposedSide === "buy" && input.openNotionalSol + input.proposedAmountSol > capitalCeilingSol + 1e-9) {
    reasons.push(
      `Would exceed capital allocation ceiling (${capitalCeilingSol.toFixed(4)} SOL; hard max ${HARD_MAX_EXPOSURE_PCT}% of wallet).`,
    );
  }
  if (input.realizedPnlDaySol <= -rules.dailyLossLimitSol) {
    reasons.push("Daily loss limit reached.");
  }
  if (input.realizedPnlWeekSol <= -rules.weeklyLossLimitSol) {
    reasons.push("Weekly loss limit reached.");
  }
  if (input.estimatedSlippageBps > rules.maxSlippageBps) {
    reasons.push(
      `Estimated slippage ${input.estimatedSlippageBps} bps exceeds your limit of ${rules.maxSlippageBps} bps.`,
    );
  }
  if (input.estimatedNetworkFeeSol > rules.maxNetworkPriorityFeeSol) {
    reasons.push("Estimated network/priority fees exceed your limit — trade skipped.");
  }
  if (input.estimatedTradingFeeSol > rules.maxTotalTradingFeesSol) {
    reasons.push(
      "Estimated trading fees exceed your limit — trade skipped. Platform fees cannot be changed by Alexis.",
    );
  }
  if (rules.approvedPlatforms.length && !rules.approvedPlatforms.includes(input.platformId)) {
    reasons.push(`Platform ${input.platformId} is not in your approved list.`);
  }
  if (rules.approvedMints.length && !rules.approvedMints.includes(input.proposedMint)) {
    reasons.push("Mint is not on your approved cryptocurrency list.");
  }
  if (
    input.proposedSide === "buy" &&
    input.estimatedLiquidityUsd != null &&
    input.estimatedLiquidityUsd < rules.minLiquidityUsd
  ) {
    reasons.push(`Liquidity below your minimum ($${rules.minLiquidityUsd}).`);
  }
  if (input.isCopyTrade && !rules.copyTradingEnabled) {
    reasons.push("Copy trading is not enabled for this account. Unrestricted autonomous copy trading stays off.");
  }
  if (rules.tradingScheduleUtcHours) {
    const hour = now.getUTCHours();
    const { startHour, endHour } = rules.tradingScheduleUtcHours;
    const inWindow =
      startHour <= endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
    if (!inWindow) reasons.push("Outside your configured trading schedule (UTC).");
  }

  const allowed = reasons.length === 0;
  return {
    allowed,
    reasons,
    skippedTradeExplanation: allowed ? null : reasons.join(" "),
    effectiveExposurePct: rules.maxCapitalAllocationPct,
    capitalCeilingSol,
  };
}
