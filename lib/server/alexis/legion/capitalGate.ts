/**
 * SyNexus Aegis capital snapshot (D07) — mirrors corps/capital rules without requiring the engine process.
 * Half-wallet hard ceiling stays 50%.
 */

export const HARD_MAX_EXPOSURE_PCT = 50;
export const EXPOSURE_ALERT_PCT = 45;

export function walletInvestCeiling(walletSol: number, feeReserveSol: number): number {
  const spendable = Math.max(0, walletSol - feeReserveSol);
  const halfWallet = Math.max(0, walletSol * (HARD_MAX_EXPOSURE_PCT / 100));
  return Math.min(spendable, halfWallet);
}

export function snapshotCapital(input: {
  walletSol: number;
  feeReserveSol: number;
  openNotionalSol: number;
  configMaxTotalExposurePercent: number;
}): { spendableSol: number; alert45: boolean; utilizationPct: number } {
  const spendableSol = Math.max(0, input.walletSol - input.feeReserveSol);
  const utilizationPct = input.walletSol > 0 ? (Math.max(0, input.openNotionalSol) / input.walletSol) * 100 : 100;
  return {
    spendableSol: Math.min(spendableSol, walletInvestCeiling(input.walletSol, input.feeReserveSol)),
    alert45: utilizationPct >= EXPOSURE_ALERT_PCT,
    utilizationPct,
  };
}
