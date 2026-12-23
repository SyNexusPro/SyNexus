/** Pure MFA policy helpers — no DOM / Supabase imports (safe for node:test). */

export function privilegedTotpRequired(input: {
  email?: string | null;
  role?: string | null;
  hasOwnerGrant: boolean;
  companionShell: boolean;
  policyExempt: boolean;
}): boolean {
  if (input.policyExempt) return false;
  if (input.companionShell) return false;
  if (input.hasOwnerGrant) return true;
  const email = (input.email || "").trim().toLowerCase();
  if (email.endsWith("@synexus.pro")) return true;
  const role = (input.role || "").trim().toLowerCase();
  return role === "owner" || role === "admin" || role === "administrator";
}

export function ownerGrantBypassesInteractiveMfaPolicy(input: {
  companionShell: boolean;
  hasOwnerGrant: boolean;
}): boolean {
  return input.companionShell && input.hasOwnerGrant;
}
