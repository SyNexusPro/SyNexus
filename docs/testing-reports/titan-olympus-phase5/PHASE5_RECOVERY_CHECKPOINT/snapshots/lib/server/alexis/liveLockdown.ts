/**
 * PROJECT OLYMPUS — mandatory live trading lockdown.
 * Live execution is hard-off for this development track.
 * Env flags alone must NEVER arm real purchases/sales/swaps/copy trades.
 * Restart, deploy, or worker boot cannot auto-enable live execution.
 */
import { gatewayLiveEnabled } from "../tradingGateway/credentials.js";

/** Compile-time / release-track hard off. Change only with explicit owner authorization. */
export const ALEXIS_LIVE_EXECUTION_HARD_OFF = true as const;

function envBitTrue(env: Record<string, string | undefined>, key: string): boolean {
  return String(env[key] || "").trim().toLowerCase() === "true";
}

export type LiveLockdownSnapshot = {
  hardOff: true;
  envAlexisLive: boolean;
  envGatewayLive: boolean;
  liveWorkersArmed: false;
  maySignOrBroadcast: false;
  mayExecuteRealFills: false;
  modeAllowed: "paper" | "approval";
  automatedModeForcedToPaper: true;
  note: string;
};

export function liveLockdownSnapshot(
  env: Record<string, string | undefined> = process.env,
): LiveLockdownSnapshot {
  return {
    hardOff: true,
    envAlexisLive: envBitTrue(env, "ALEXIS_LIVE_TRADING_ENABLED"),
    envGatewayLive: gatewayLiveEnabled(env),
    liveWorkersArmed: false,
    maySignOrBroadcast: false,
    mayExecuteRealFills: false,
    modeAllowed: "paper",
    automatedModeForcedToPaper: true,
    note:
      ALEXIS_LIVE_EXECUTION_HARD_OFF
        ? "Olympus hard lockdown: live trading is forbidden even if ALEXIS_LIVE_TRADING_ENABLED or TITAN_GATEWAY_LIVE_ENABLED is true. Paper/simulation only."
        : "Live path evaluation (hard off disabled — should not occur on this track).",
  };
}

/** Always false while ALEXIS_LIVE_EXECUTION_HARD_OFF is true. */
export function liveExecutionPermitted(
  _env: Record<string, string | undefined> = process.env,
): boolean {
  if (ALEXIS_LIVE_EXECUTION_HARD_OFF) return false;
  return false;
}

export function assertPaperOnlyOrThrow(context: string): void {
  if (!liveExecutionPermitted()) {
    // Soft assert for call sites that must never proceed to broadcast.
    if (ALEXIS_LIVE_EXECUTION_HARD_OFF) return;
  }
  throw new Error(`Live execution blocked (${context}). Paper/simulation only.`);
}

export function coerceModeToPaperSafe(
  mode: "paper" | "approval" | "automated",
): "paper" | "approval" {
  if (mode === "automated") return "paper";
  return mode;
}
