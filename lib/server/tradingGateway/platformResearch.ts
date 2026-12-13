/**
 * Official integration research notes for Alexis Universal Trading Gateway.
 * Never mark an unverified integration as operational live trading.
 */
export type PlatformResearchRow = {
  id: string;
  name: string;
  officialDocs: string;
  integrationPath: string;
  oauthOrDelegated: string;
  liveTradingStatus: "not_enabled" | "simulate_only" | "quote_only" | "requires_partner_approval";
  commercialUseNote: string;
  jurisdictionNote: string;
};

export function listPlatformResearch(): PlatformResearchRow[] {
  return [
    {
      id: "coinbase_advanced",
      name: "Coinbase Advanced",
      officialDocs: "https://docs.cdp.coinbase.com/",
      integrationPath: "Official CDP / Advanced Trade APIs + OAuth where available",
      oauthOrDelegated: "Prefer official OAuth; store only server-side client credentials",
      liveTradingStatus: "requires_partner_approval",
      commercialUseNote: "Enable live only after Coinbase developer/partner terms permit the SyNexus commercial use case.",
      jurisdictionNote: "Customer eligibility and geo restrictions are enforced by Coinbase — never bypass.",
    },
    {
      id: "kraken",
      name: "Kraken",
      officialDocs: "https://docs.kraken.com/api/",
      integrationPath: "REST/WS APIs; member API keys if no delegated OAuth for SyNexus",
      oauthOrDelegated: "No SyNexus-compatible delegated OAuth trading flow today — disclose limitation",
      liveTradingStatus: "not_enabled",
      commercialUseNote: "Do not collect frontend secrets. If keys are ever supported, require trade-only scopes with withdrawals disabled.",
      jurisdictionNote: "Respect Kraken geo and KYC restrictions; never bypass 2FA.",
    },
    {
      id: "jupiter",
      name: "Jupiter",
      officialDocs: "https://dev.jup.ag/docs/api",
      integrationPath: "Official lite quote/swap APIs already used by SyNexus /api/trade/*",
      oauthOrDelegated: "Wallet signature for swaps; no custodial key",
      liveTradingStatus: "quote_only",
      commercialUseNote: "Quotes available; automated live fills remain feature-flagged and owner-gated.",
      jurisdictionNote: "Non-custodial DEX aggregator — customer signs in their wallet.",
    },
    {
      id: "raydium",
      name: "Raydium",
      officialDocs: "https://docs.raydium.io/raydium/",
      integrationPath: "Official API + wallet sign; discovery currently simulate/catalog",
      oauthOrDelegated: "Wallet signature",
      liveTradingStatus: "simulate_only",
      commercialUseNote: "Do not claim live Raydium execution complete until adapter is owner-armed and tested.",
      jurisdictionNote: "Customer retains wallet custody.",
    },
    {
      id: "phantom",
      name: "Phantom",
      officialDocs: "https://docs.phantom.com/",
      integrationPath: "Wallet Standard / Reown AppKit connect + sign",
      oauthOrDelegated: "Limited/revocable permissions where supported; else per-tx signature",
      liveTradingStatus: "not_enabled",
      commercialUseNote: "Phantom is connectivity, not an exchange. Never request seed phrases.",
      jurisdictionNote: "Customer owns the wallet.",
    },
  ];
}
