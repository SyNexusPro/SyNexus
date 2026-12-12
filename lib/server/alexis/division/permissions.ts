/**
 * Independently permissioned Alexis trading roles.
 * Permissions are enforced here, not by prompt text.
 * Existing Myrmidon specialists remain the underlying capability set.
 */
export const FIVE_AGENT_POLICY_VERSION = "alexis-five-agent-2026.12.11";

export type DivisionRole = "spotter" | "researcher" | "challenger" | "risk" | "operator" | "alexis" | "hera" | "owner";

export type DivisionAction =
  | "detect"
  | "verify"
  | "veto"
  | "size"
  | "reserve"
  | "approve"
  | "simulate"
  | "submit"
  | "sign"
  | "override_veto"
  | "loosen_risk"
  | "change_strategy";

const GRANTS: Record<DivisionRole, ReadonlySet<DivisionAction>> = {
  spotter: new Set(["detect"]),
  researcher: new Set(["verify"]),
  challenger: new Set(["verify", "veto"]),
  risk: new Set(["size", "reserve"]),
  operator: new Set(["simulate"]),
  alexis: new Set(["approve"]),
  hera: new Set([]),
  owner: new Set(["approve", "change_strategy", "loosen_risk"]),
};

export function roleMay(role: DivisionRole, action: DivisionAction): boolean {
  if (action === "sign" || action === "override_veto" || action === "submit") return false;
  return GRANTS[role]?.has(action) === true;
}

export function assertRoleMay(role: DivisionRole, action: DivisionAction): { ok: boolean; reason: string | null } {
  if (roleMay(role, action)) return { ok: true, reason: null };
  return { ok: false, reason: `${role} is not permitted to ${action}.` };
}

export function discovererCannotFinish(role: DivisionRole): boolean {
  return role === "spotter" || role === "researcher";
}
