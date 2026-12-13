export type TradeState =
  | "DETECTED"
  | "VERIFIED"
  | "CLEARED"
  | "RESERVED"
  | "AWAITING_SIGNATURE"
  | "SUBMITTED"
  | "CONFIRMED"
  | "RECONCILED"
  | "REJECTED"
  | "EXPIRED"
  | "UNKNOWN"
  | "FROZEN";

const FORWARD: Record<string, TradeState> = {
  DETECTED: "VERIFIED",
  VERIFIED: "CLEARED",
  CLEARED: "RESERVED",
  RESERVED: "AWAITING_SIGNATURE",
  AWAITING_SIGNATURE: "SUBMITTED",
  SUBMITTED: "CONFIRMED",
  CONFIRMED: "RECONCILED",
};

const TERMINAL = new Set<TradeState>(["REJECTED", "EXPIRED", "UNKNOWN", "FROZEN", "RECONCILED"]);

export function advanceTradeState(current: TradeState, next: TradeState): { ok: boolean; state: TradeState; reason: string | null } {
  if (next === "REJECTED" || next === "EXPIRED" || next === "UNKNOWN" || next === "FROZEN") {
    if (TERMINAL.has(current) && current !== "FROZEN") {
      return { ok: false, state: current, reason: "Terminal state cannot change." };
    }
    return { ok: true, state: next, reason: null };
  }
  if (FORWARD[current] !== next) {
    return { ok: false, state: current, reason: `Cannot move from ${current} to ${next}.` };
  }
  return { ok: true, state: next, reason: null };
}
