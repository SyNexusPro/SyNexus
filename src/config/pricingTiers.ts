/**
 * Public membership tiers. List prices are USD.
 * Starter is $10/month and Advanced is $20/month.
 * Pro sits between those offers and has no separate published price.
 */

import { SYNEXUS_NEXT_LEVEL_PRICE_USD, SYNEXUS_PANTHEON_PRICE_USD } from "./proPricing";

export type BillingFrequency = "month" | "year";

export type TierName = "Starter" | "Pro" | "Advanced";

export type TierId = "starter" | "pro" | "advanced";

export interface Tier {
  name: TierName;
  id: TierId;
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
  const starterMonth = SYNEXUS_NEXT_LEVEL_PRICE_USD;
  const advancedMonth = SYNEXUS_PANTHEON_PRICE_USD;
  return [
    {
      name: "Starter",
      id: "starter",
      description: "Hera, scans, and wallet-aware tools to get going.",
      features: [
        "Hera conversation and market discovery",
        "Token security checks",
        "Connect any Solana wallet via WalletConnect",
        "Read-only holdings and advisory risk analysis",
        "Members-only social network is not included",
      ],
      featured: false,
      membership: "next_level",
      priceUsd: { month: starterMonth, year: yearly(starterMonth) },
    },
    {
      name: "Pro",
      id: "pro",
      description: "Deeper Hera access and priority surfaces for active operators.",
      features: [
        "Everything in Starter",
        "Priority Hera capabilities",
        "Faster refresh on intel surfaces",
        "Members-only social network is not included",
        "SyNexus platform fee still applies on future swaps",
      ],
      featured: true,
      membership: "next_level",
      priceUsd: { month: null, year: null },
    },
    {
      name: "Advanced",
      id: "advanced",
      description: "Full Pantheon access — community plus zero SyNexus trading fees.",
      features: [
        "Everything in Pro",
        "Members-only social network",
        "Premium Hera capabilities",
        "Zero SyNexus platform trading/swap fees when trading is enabled",
        "Blockchain and third-party venue fees still apply",
      ],
      featured: false,
      membership: "pantheon",
      priceUsd: { month: advancedMonth, year: yearly(advancedMonth) },
    },
  ];
}

export function formatTierPrice(amount: number | null): string {
  if (amount == null) return "Between $10 and $20";
  return `$${amount}`;
}

/** Canonical store product id written by the membership ledger. */
export function canonicalProductForTier(id: TierId, frequency: BillingFrequency): string {
  if (id === "advanced") {
    return frequency === "year" ? "the_pantheon_annual" : "the_pantheon_monthly";
  }
  if (id === "pro") {
    return frequency === "year" ? "pro_annual" : "pro_monthly";
  }
  return frequency === "year" ? "starter_annual" : "starter_monthly";
}
