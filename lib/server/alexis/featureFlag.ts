/**
 * Alexis Pantheon member surface.
 * Paper/simulation is enabled by default (live trading remains Olympus hard-off).
 * Set ALEXIS_PANTHEON_ENABLED=false to hide member access without removing code.
 */
export function alexisPantheonFeatureEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const raw = String(env.ALEXIS_PANTHEON_ENABLED ?? "true").trim().toLowerCase();
  return raw !== "false" && raw !== "0" && raw !== "off" && raw !== "no";
}

export function alexisFeatureBlockedReason(
  env: Record<string, string | undefined> = process.env,
): string | null {
  if (alexisPantheonFeatureEnabled(env)) return null;
  return "Alexis Pantheon surface is disabled (ALEXIS_PANTHEON_ENABLED=false). Live customer trading stays hard-off regardless.";
}
