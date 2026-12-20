/**
 * Public membership tiers. List prices are USD.
 * Customer-facing names: Next Level ($10) and Pantheon ($20).
 * Next Level includes existing Priority benefits (no standalone Priority subscription).
 * Store product identifiers (starter_*, pantheon_*, etc.) stay stable for ledger sync.
 */

import { SYNEXUS_NEXT_LEVEL_PRICE_USD, SYNEXUS_PANTHEON_PRICE_USD } from "./proPricing";

export type BillingFrequency = "month" | "year";

/** Customer-facing labels (two active published tiers; legacy "Next Level Priority" kept in union for type compatibility). */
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
  /** Included Priority benefits bundled inside Next Level. */
  priorityFeatures?: string[];
  featured: boolean;
  /** Membership entitlement this price grants after a store sync. */
  membership: "next_level" | "pantheon";
  /** Null when the plan has no single published amount. */
  priceUsd: { month: number | null; year: number | null };
}

function yearly(month: number | null): number | null {
  return month == null ? null : month * 12;
}

export const NEXT_LEVEL_PRIORITY_BENEFITS: readonly string[] = [
  "Priority Hera capabilities",
  "Faster refresh on intel surfaces",
  "Deeper Hera access for active users",
];

export function readPricingTiers(): Tier[] {
  const nextLevelMonth = SYNEXUS_NEXT_LEVEL_PRICE_USD;
  const pantheonMonth = SYNEXUS_PANTHEON_PRICE_USD;
  return [
    {
      name: "Next Level",
      id: "starter",
      legacyAlias: "Starter",
      description: "Core AI tools for smarter, safer crypto.",
      features: [
        "Hera – AI conversation & market discovery",
        "SynScan – token security & risk checks",
        "WalletConnect – link any Solana wallet",
        "Read-only holdings & advisory risk analysis",
        "No social network | No Alexis",
      ],
      priorityFeatures: [...NEXT_LEVEL_PRIORITY_BENEFITS],
      featured: false,
      membership: "next_level",
      priceUsd: { month: nextLevelMonth, year: yearly(nextLevelMonth) },
    },
    {
      name: "Pantheon",
      id: "advanced",
      legacyAlias: "Advanced",
      description: "The full SyNexus experience — community, Alexis, and advanced trading intelligence.",
      features: [
        "Everything in Next Level, plus:",
        "Members-only social network",
        "Alexis trading intelligence (paper/simulation; live hard-off)",
        "Zero SyNexus platform fees when trading is enabled",
        "Blockchain & third-party venue fees apply",
      ],
      featured: true,
      membership: "pantheon",
      priceUsd: { month: pantheonMonth, year: yearly(pantheonMonth) },
    },
  ];
}

export function formatTierPrice(amount: number | null): string {
  if (amount == null) return "—";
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
