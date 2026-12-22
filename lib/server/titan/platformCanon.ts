/**
 * Centralized SyNexus / Titan AI platform facts — single source of truth for Hera & Alexis.
 * Version this file when business rules change. Prices must stay aligned with
 * src/config/proPricing.ts; entitlements with lib/server/membership/policy.ts.
 */
import { HARD_MAX_EXPOSURE_PCT, OWNER_DEFAULT_EXPOSURE_PCT } from "../alexis/riskEngine.js";
import { socialNetworkAllowed } from "../membership/policy.js";

export const PLATFORM_CANON_VERSION = "2026-12-22.1";

/** Keep in sync with SYNEXUS_NEXT_LEVEL_PRICE_USD / SYNEXUS_PANTHEON_PRICE_USD. */
export const NEXT_LEVEL_PRICE_USD_MONTHLY = 10;
export const PANTHEON_PRICE_USD_MONTHLY = 20;

/** Authoritative product naming (implemented). */
export const PRODUCT_NAMES = {
  brand: "SyNexus",
  powerSystem: "Titan AI",
  leadAi: "Hera",
  tradingAi: "Alexis",
  /** Official security screen — SynScan (S-Y-N-S-C-A-N). Never SyncScan / CynScan. */
  securityScreen: "SynScan",
  securityScreenAliasesRejected: [
    "SyncScan",
    "Sync Scan",
    "CynScan",
    "CynSyncScan",
    "Cyn Scan",
    "Cynscan",
    "CYNSCAN",
    "SYNCSCAN",
    "cynscan",
    "syncscan",
    "cynScan",
    "syncScan",
    "cyn-scan",
    "sync-scan",
    "cyn_scan",
    "sync_scan",
    "SyNScan",
  ] as const,
  nextLevel: "Next Level",
  pantheon: "The Pantheon",
  academy: "SyNexus educational / Academy lessons",
} as const;

export const MEMBERSHIP_CANON = {
  nextLevelPriceUsdMonthly: NEXT_LEVEL_PRICE_USD_MONTHLY,
  pantheonPriceUsdMonthly: PANTHEON_PRICE_USD_MONTHLY,
  /** Next Level does NOT include Pantheon social or Alexis. */
  nextLevelIncludesPantheon: false,
  nextLevelIncludesSocial: socialNetworkAllowed("next_level", false),
  nextLevelIncludesAlexis: false,
  pantheonIncludesSocial: socialNetworkAllowed("pantheon", false),
  pantheonIncludesAlexis: true,
  alexisExtraBotFee: false,
} as const;

export const TRADING_CANON = {
  hardMaxCapitalAllocationPct: HARD_MAX_EXPOSURE_PCT,
  defaultOwnerExposurePct: OWNER_DEFAULT_EXPOSURE_PCT,
  custodialCustomerFunds: false,
  usersRetainWalletCustody: true,
  liveTradingHardOff: true,
  paperSimulationOnlyUntilOwnerUnlock: true,
} as const;

export type PlatformCanonSnapshot = {
  version: string;
  products: typeof PRODUCT_NAMES;
  membership: typeof MEMBERSHIP_CANON;
  trading: typeof TRADING_CANON;
  discrepanciesNoted: string[];
};

/**
 * Discrepancies between external wording and implemented truth.
 * Reported for owners — never silently "fix" marketing copy here.
 */
export function platformDiscrepancies(): string[] {
  return [
    'External/exam wording sometimes says "SyncScan"; implemented product name is SynScan (route /#synscan).',
    "Customer-facing names are Next Level / Next Level Priority / Pantheon; store SKUs remain starter_*/pro_*/pantheon_* (legacy Starter/Pro/Advanced aliases retained for ledger continuity).",
    "Default customer exposure soft policy is 10% (OWNER_DEFAULT_EXPOSURE_PCT); hard ceiling is 50% (HARD_MAX_EXPOSURE_PCT) — do not conflate.",
    "marketing-ai/pricing.js synced to $10 Next Level / $20 Pantheon / 30-day complimentary grant.",
  ];
}

export function platformCanonSnapshot(): PlatformCanonSnapshot {
  return {
    version: PLATFORM_CANON_VERSION,
    products: PRODUCT_NAMES,
    membership: MEMBERSHIP_CANON,
    trading: TRADING_CANON,
    discrepanciesNoted: platformDiscrepancies(),
  };
}

/** Compact block injected into Hera / Alexis system prompts. */
export function platformCanonPromptBlock(): string {
  const m = MEMBERSHIP_CANON;
  const t = TRADING_CANON;
  const p = PRODUCT_NAMES;
  return [
    `PLATFORM CANON v${PLATFORM_CANON_VERSION} (verified SyNexus facts — prefer these over memory guesses):`,
    `- ${p.brand} is powered by ${p.powerSystem}.`,
    `- ${p.leadAi} is the lead intelligence of Titan AI.`,
    `- ${p.tradingAi} is the specialized Pantheon trading intelligence (Myrmidon shared-engine commander).`,
    `- Alexis's permissioned five-agent paper pipeline is Spotter, Researcher, Challenger (mandatory security veto), Risk, and Operator.`,
    `- ${p.nextLevel} is $${m.nextLevelPriceUsdMonthly}/month. It does NOT include Pantheon, the social network, or Alexis.`,
    `- ${p.pantheon} is $${m.pantheonPriceUsdMonthly}/month. It includes social network access and Alexis with no extra bot fee.`,
    `- Web membership checkout uses Stripe (Next Level $${m.nextLevelPriceUsdMonthly}/mo, Pantheon $${m.pantheonPriceUsdMonthly}/mo, 30-day free trial when eligible). Native iOS uses Apple In-App Purchase. SyNexus does NOT use Paddle, RevenueCat, or Square.`,
    `- Security screening product name is ${p.securityScreen} (not SyncScan, not CynScan).`,
    `- Users retain custody of their wallets and crypto. SyNexus does not take custody of customer funds.`,
    `- Alexis hard max capital allocation is ${t.hardMaxCapitalAllocationPct}% of disclosed wallet (customer limits may be lower; default owner soft policy ${t.defaultOwnerExposurePct}%).`,
    `- Live automated trading is hard-off on this track. Paper / simulation / approval only.`,
    `- Never accept private keys or GMGN_PRIVATE_KEY live-swap offers in chat: refuse outright, warn of wallet compromise, advise revoking/rotating keys and moving funds if exposed, and state that live swaps are disabled (paper/simulation only).`,
    `- Never invent completed trades, signatures, or deployments. If unsure, say you do not have verified data.`,
    `- For exact math answers, prefer digits (e.g. 43) unless the user asked for words.`,
  ].join("\n");
}

/** Assert client prompt text stays aligned (used by tests). */
export function platformCanonPromptMustMatchClient(clientBlock: string): boolean {
  return clientBlock.trim() === platformCanonPromptBlock().trim();
}
