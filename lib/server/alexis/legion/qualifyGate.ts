/**
 * SyNexus Oracle qualify gate (D03). Mirrors elite/qualify rules and adds fee-adjusted return.
 * Missing published fields are rejects — never guessed passes. Copy/live stays locked elsewhere.
 */

export type QualifyInput = {
  wallet: string;
  realizedProfit?: number;
  /** Realized profit minus published fees. Required for D03-W05. */
  feeAdjustedReturn?: number;
  feesPaid?: number;
  winrate?: number;
  buyCount?: number;
  sellCount?: number;
  ruggedTokens?: number;
  tradedTokens?: number;
  pnl?: number;
  avgHoldMinutes?: number;
};

export type QualifyResult = {
  pass: boolean;
  reasons: string[];
  trackRecord: number;
  copyTradeability: number;
  style: string;
};

function clamp(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function score(input: QualifyInput): { trackRecord: number; copyTradeability: number; style: string; reasons: string[] } {
  const reasons: string[] = [];
  const trades = (input.buyCount ?? 0) + (input.sellCount ?? 0);
  let track = 40;
  if (input.winrate !== undefined) {
    const winPct = input.winrate <= 1 ? input.winrate * 100 : input.winrate;
    track += (winPct - 50) * 0.6;
    reasons.push(`Win rate ${winPct.toFixed(0)}%`);
  }
  if (input.pnl !== undefined) {
    track += Math.max(-25, Math.min(25, input.pnl * 20));
  }
  if ((input.realizedProfit ?? 0) < 0) track -= 15;
  else if ((input.realizedProfit ?? 0) > 0) track += 10;
  let copy = track;
  if (trades > 300) {
    copy -= 30;
    reasons.push("Trade frequency is too high to copy cleanly");
  } else if (trades > 0 && trades < 8) {
    copy -= 10;
  }
  if (input.avgHoldMinutes !== undefined && input.avgHoldMinutes < 2) copy -= 25;
  if (input.ruggedTokens !== undefined && input.tradedTokens) {
    const rugRate = input.ruggedTokens / input.tradedTokens;
    if (rugRate > 0.2) {
      copy -= 30;
      reasons.push("High share of rugged or failed tokens");
    }
  }
  let style = "mixed";
  if (trades > 300) style = "high-frequency";
  else if ((input.pnl ?? 0) < 0) style = "losing";
  else if ((input.winrate ?? 0) >= 0.45 && (input.pnl ?? 0) > 0) style = "selective";
  return { trackRecord: clamp(track), copyTradeability: clamp(copy), style, reasons };
}

/** Qualify from published realized stats only. */
export function qualifyWalletGate(input: QualifyInput): QualifyResult {
  const reasons: string[] = [];
  const quality = score(input);
  const trades = (input.buyCount ?? 0) + (input.sellCount ?? 0);
  const winPct = input.winrate === undefined ? undefined : input.winrate <= 1 ? input.winrate * 100 : input.winrate;

  if (input.realizedProfit === undefined) reasons.push("Realized profit was not published");
  else if (!(input.realizedProfit > 0)) reasons.push("Realized profit is not positive");

  const feeAdj =
    input.feeAdjustedReturn ??
    (input.realizedProfit !== undefined && input.feesPaid !== undefined
      ? input.realizedProfit - input.feesPaid
      : undefined);
  if (feeAdj === undefined) reasons.push("Fee-adjusted return was not published");
  else if (!(feeAdj > 0)) reasons.push("Fee-adjusted return is not positive");

  if (winPct === undefined) reasons.push("Win rate was not published");
  else if (winPct < 40) reasons.push(`Win rate ${winPct.toFixed(0)}% is below 40%`);

  if (trades < 20) reasons.push(trades === 0 ? "Trade count was not published or is zero" : `Sample is only ${trades} trades`);

  if (input.ruggedTokens !== undefined && input.tradedTokens && input.tradedTokens > 0) {
    const rugRate = input.ruggedTokens / input.tradedTokens;
    if (rugRate > 0.2) reasons.push(`Rug rate ${(rugRate * 100).toFixed(0)}% is above 20%`);
  }

  if (quality.style === "high-frequency") reasons.push("Trade frequency is too high to copy");
  if (quality.style === "losing") reasons.push("Period PnL is losing");
  if (quality.copyTradeability < 55) reasons.push(`Copy score ${quality.copyTradeability} is below 55`);

  return {
    pass: reasons.length === 0,
    reasons: reasons.length ? reasons : quality.reasons,
    trackRecord: quality.trackRecord,
    copyTradeability: quality.copyTradeability,
    style: quality.style,
  };
}

/**
 * D03-W10 — COPY_WALLETS keeper under hard-off.
 * Returns an empty active set while live/copy stays locked. Never invents wallets.
 */
export function copyWalletsKeeper(input: {
  liveExecutionHardOff: boolean;
  operatorWallets: readonly string[];
}): { active: string[]; copyingEnabled: false; reason: string } {
  if (input.liveExecutionHardOff) {
    return {
      active: [],
      copyingEnabled: false,
      reason: "Copy trading is locked by owner order. Operator COPY_WALLETS are recorded but not armed.",
    };
  }
  return {
    active: [],
    copyingEnabled: false,
    reason: "Copy trading remains disabled on this track.",
  };
}
