/**
 * Emergency freeze for new trade submissions.
 * Resume requires successful reconciliation and explicit owner authorization.
 * Existing position monitoring remains allowed while frozen.
 */
export type FreezeReason =
  | "security_check_failed"
  | "required_api_unavailable"
  | "stale_market_data"
  | "accounting_conflict"
  | "daily_loss_limit"
  | "transaction_unverified"
  | "journal_write_failed"
  | "unauthorized_change"
  | "outdated_build";

type FreezeState = {
  frozen: boolean;
  reasons: FreezeReason[];
  reconciled: boolean;
  monitoringContinues: true;
};

const state: FreezeState = {
  frozen: false,
  reasons: [],
  reconciled: true,
  monitoringContinues: true,
};

export function freezeSnapshot(): FreezeState & { reasons: FreezeReason[] } {
  return { ...state, reasons: [...state.reasons] };
}

export function resetFreezeForTests() {
  state.frozen = false;
  state.reasons = [];
  state.reconciled = true;
}

export function freezeNewSubmissions(reason: FreezeReason) {
  state.frozen = true;
  state.reconciled = false;
  if (!state.reasons.includes(reason)) state.reasons.push(reason);
}

export function markReconciled() {
  state.reconciled = true;
}

export function resumeAfterFault(input: { ownerAuthorized: boolean; reconciled: boolean }): {
  ok: boolean;
  reason: string;
} {
  if (!input.ownerAuthorized) return { ok: false, reason: "Owner authorization is required before resuming." };
  if (!input.reconciled || !state.reconciled) {
    return { ok: false, reason: "Successful reconciliation is required before resuming." };
  }
  state.frozen = false;
  state.reasons = [];
  return { ok: true, reason: "Resumed after owner authorization and reconciliation." };
}

export function newSubmissionsAllowed(): boolean {
  return !state.frozen;
}
