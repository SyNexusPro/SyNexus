/**
 * Hard gate for Alexis live / automated fills.
 * Olympus track: liveExecutionPermitted is always false — env flags cannot arm real trading.
 */
import {
  ALEXIS_LIVE_EXECUTION_HARD_OFF,
  liveExecutionPermitted,
  liveLockdownSnapshot,
} from "./liveLockdown.js";

/**
 * Historical env check. Prefer liveExecutionPermitted() for execution paths.
 * While ALEXIS_LIVE_EXECUTION_HARD_OFF is true, this returns false even if the env is set.
 */
export function alexisLiveTradingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  if (ALEXIS_LIVE_EXECUTION_HARD_OFF) return false;
  return String(env.ALEXIS_LIVE_TRADING_ENABLED || "").trim().toLowerCase() === "true";
}

/** Raw env bit for lockdown diagnostics (does not authorize execution). */
export function alexisLiveTradingEnvRequested(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return String(env.ALEXIS_LIVE_TRADING_ENABLED || "").trim().toLowerCase() === "true";
}

export function alexisLiveBlockedReason(env: Record<string, string | undefined> = process.env): string | null {
  if (liveExecutionPermitted(env)) return null;
  const snap = liveLockdownSnapshot(env);
  if (ALEXIS_LIVE_EXECUTION_HARD_OFF) {
    return snap.note;
  }
  return "Live automated trading stays off until wallet permissions, security, subscription enforcement, and transaction execution are verified.";
}

export { liveExecutionPermitted, liveLockdownSnapshot, ALEXIS_LIVE_EXECUTION_HARD_OFF };
