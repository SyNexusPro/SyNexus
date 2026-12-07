/**
 * Alexis Pantheon surface is disabled by default until owner testing approval.
 * Does not delete or replace engine code — only gates member-facing enablement.
 */
export function alexisPantheonFeatureEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return String(env.ALEXIS_PANTHEON_ENABLED || "").trim().toLowerCase() === "true";
}

export function alexisFeatureBlockedReason(
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (alexisPantheonFeatureEnabled(env)) return null;
  return "Alexis Pantheon integration is behind a feature flag (ALEXIS_PANTHEON_ENABLED). Live customer trading stays off until owner testing approval.";
}
