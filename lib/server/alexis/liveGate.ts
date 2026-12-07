/**
 * Hard gate for Alexis live / automated fills.
 * Keep disabled until wallet permissions, Pantheon enforcement,
 * SyNScan risk screening, and transaction execution are verified.
 */
export function alexisLiveTradingEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return String(env.ALEXIS_LIVE_TRADING_ENABLED || "").trim().toLowerCase() === "true";
}

export function alexisLiveBlockedReason(env: Record<string, string | undefined> = process.env): string | null {
  if (alexisLiveTradingEnabled(env)) return null;
  return "Live automated trading stays off until wallet permissions, security, subscription enforcement, and transaction execution are verified.";
}
