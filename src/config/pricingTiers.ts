/**
 * Public membership tiers. List prices are USD.
 * Customer-facing names: Next Level ($10) and Pantheon ($20).
 * Store product identifiers (starter_*, pantheon_*, etc.) stay stable for ledger sync.
 */

import { SYNEXUS_NEXT_LEVEL_PRICE_USD, SYNEXUS_PANTHEON_PRICE_USD } from "./proPricing";

export type BillingFrequency = "month" | "year";

/** Customer-facing labels (Phase 3 terminology alignment). */
export type TierName = "Next Level" | "Next Level Priority" | "Pantheon";

/** Stable internal ids — do not rename; store SKUs depend on these. */
export type TierId = "starter" | "pro" | "advanced";

export interface Tier {
  name: TierName;
  id: TierId;
  /** Legacy storefront alias for support/docs continuity. */
  legacyAlias: "Starter" | "Pro" | "Advanced";
  description: string;
  features: string[];
  featured: boolean;
  /** Membership entitlement this price grants after a store sync. */
  membership: "next_level" | "pantheon";
  /** Null when the plan has no single published amount. */
  priceUsd: { month: number | null; year: number | null };
}

function yearly(month: number | null): number | null {
  return month == null ? null : month * 12;
}

export function readPricingTiers(): Tier[] {
  const nextLevelMonth = SYNEXUS_NEXT_LEVEL_PRICE_USD;
  const pantheonMonth = SYNEXUS_PANTHEON_PRICE_USD;
  return [
    {
      name: "Next Level",
      id: "starter",
      legacyAlias: "Starter",
      description: "Hera, SyNScan, and wallet-aware tools to get going.",
      features: [
        "Hera conversation and market discovery",
        "SyNScan token security checks",
        "Connect any Solana wallet via WalletConnect",
        "Read-only holdings and advisory risk analysis",
        "Does not include Pantheon social network or Alexis",
      ],
      featured: false,
      membership: "next_level",
      priceUsd: { month: nextLevelMonth, year: yearly(nextLevelMonth) },
    },
    {
      name: "Next Level Priority",
      id: "pro",
      legacyAlias: "Pro",
      description: "Deeper Hera access for active operators — still Next Level entitlement (no social / no Alexis).",
      features: [
        "Everything in Next Level",
        "Priority Hera capabilities",
        "Faster refresh on intel surfaces",
        "Does not include Pantheon social network or Alexis",
        "SyNexus platform fee still applies on future swaps",
      ],
      featured: true,
      membership: "next_level",
      priceUsd: { month: null, year: null },
    },
    {
      name: "Pantheon",
      id: "advanced",
      legacyAlias: "Advanced",
      description: "Full Pantheon — community, Alexis, and zero SyNexus trading fees when trading is enabled.",
      features: [
        "Everything in Next Level Priority",
        "Members-only social network",
        "Alexis trading intelligence included (paper/simulation; live hard-off)",
        "Zero SyNexus platform trading/swap fees when trading is enabled",
        "Blockchain and third-party venue fees still apply",
      ],
      featured: false,
      membership: "pantheon",
      priceUsd: { month: pantheonMonth, year: yearly(pantheonMonth) },
    },
  ];
}

export function formatTierPrice(amount: number | null): string {
  if (amount == null) return "Contact support / between published Next Level and Pantheon offers";
  return `$${amount}`;
}

/** Canonical store product id written by the membership ledger — unchanged. */
export function canonicalProductForTier(id: TierId, frequency: BillingFrequency): string {
  if (id === "advanced") {
    return frequency === "year" ? "the_pantheon_annual" : "the_pantheon_monthly";
  }
  if (id === "pro") {
    return frequency === "year" ? "pro_annual" : "pro_monthly";
  }
  return frequency === "year" ? "starter_annual" : "starter_monthly";
}
