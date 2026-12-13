/**
 * Apple-compliant subscription architecture (StoreKit / App Store Connect).
 * Preserves existing membership ledger + web/complimentary benefits.
 *
 * Product IDs must match App Store Connect and policy.ts PANTHEON/NEXT_LEVEL sets.
 * Live StoreKit purchases require owner-approved Team + IAP capability + products.
 * RevenueCat may front App Store Server Notifications later without changing entitlement mapping.
 */
import { applyWebhookEvent, type ApplyWebhookResult } from "./store.js";
import { productTier } from "./policy.js";

export const APPLE_IAP_PRODUCTS = {
  next_level_monthly: "next_level_monthly",
  next_level_annual: "next_level_annual",
  pantheon_monthly: "pantheon_monthly",
  the_pantheon_monthly: "the_pantheon_monthly",
  pantheon_annual: "the_pantheon_annual",
} as const;

export type AppleIapPlatform = "ios" | "web" | "android" | "unknown";

export function resolveCheckoutPlatform(input: {
  capacitorPlatform?: string | null;
  userAgent?: string | null;
}): AppleIapPlatform {
  const cap = (input.capacitorPlatform || "").trim().toLowerCase();
  if (cap === "ios") return "ios";
  if (cap === "android") return "android";
  const ua = (input.userAgent || "").toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  return "web";
}

/**
 * iOS digital unlocks must use IAP (Guideline 3.1.1).
 * Web may continue complimentary grants and any separately permitted web billing.
 * Android keeps the existing web-subscribe path (see androidSubscription.ts).
 */
export function checkoutPolicyForPlatform(platform: AppleIapPlatform): {
  digitalUnlock: "apple_iap" | "web_subscribe" | "complimentary_only" | "unavailable";
  preserveWebMembership: true;
  note: string;
} {
  if (platform === "ios") {
    return {
      digitalUnlock: "apple_iap",
      preserveWebMembership: true,
      note: "iOS Pantheon/Next Level unlocks use App Store In-App Purchase. Existing store ledger entitlements and complimentary grants remain honored.",
    };
  }
  if (platform === "android") {
    return {
      digitalUnlock: "web_subscribe",
      preserveWebMembership: true,
      note: "Android continues the synexus.pro web subscription path. Membership benefits resolve from the shared ledger.",
    };
  }
  if (platform === "web") {
    return {
      digitalUnlock: "complimentary_only",
      preserveWebMembership: true,
      note: "Web checkout remains disabled in-app; complimentary Next Level grant and restored store entitlements still apply.",
    };
  }
  return {
    digitalUnlock: "unavailable",
    preserveWebMembership: true,
    note: "Platform could not be determined.",
  };
}

export type AppleEntitlementEvent = {
  eventId: string;
  appUserId: string;
  productId: string | null;
  status: "active" | "expired" | "canceled" | "billing_issue" | "trialing";
  expiresAt: string | null;
  eventType: string;
  source: "app_store" | "revenuecat" | "restore";
};

/** Maps an Apple/store entitlement event onto the existing membership ledger. */
export async function applyAppleEntitlementEvent(
  env: Record<string, string | undefined>,
  event: AppleEntitlementEvent,
): Promise<ApplyWebhookResult> {
  const productId = event.productId?.trim() || null;
  if (productId && !productTier(productId) && event.status === "active") {
    return "failed";
  }
  return applyWebhookEvent(env, {
    eventId: `apple:${event.source}:${event.eventId}`,
    userId: event.appUserId,
    eventType: event.eventType,
    productId,
    status: event.status,
    expiresAt: event.expiresAt,
    provider: "store",
  });
}

export function appleIapReadiness(env: Record<string, string | undefined> = process.env): {
  productsConfigured: boolean;
  sharedSecretConfigured: boolean;
  webhookSecretConfigured: boolean;
  storekitEnabled: boolean;
  blockers: string[];
} {
  const sharedSecret = Boolean((env.APPLE_IAP_SHARED_SECRET || "").trim());
  const webhookSecret = Boolean((env.APPLE_IAP_WEBHOOK_SECRET || env.REVENUECAT_WEBHOOK_SECRET || "").trim());
  const storekitEnabled = String(env.APPLE_IAP_ENABLED || "").trim().toLowerCase() === "true";
  const blockers: string[] = [];
  if (!storekitEnabled) blockers.push("APPLE_IAP_ENABLED is not true (purchases stay scaffolded).");
  if (!sharedSecret) blockers.push("APPLE_IAP_SHARED_SECRET not set (needed for receipt/server verification).");
  if (!webhookSecret) blockers.push("APPLE_IAP_WEBHOOK_SECRET (or REVENUECAT_WEBHOOK_SECRET) not set.");
  blockers.push("App Store Connect products + paid Apps Agreement require owner Apple Developer authorization.");
  blockers.push("Xcode Team ID + In-App Purchase capability required before TestFlight IAP testing.");
  return {
    productsConfigured: true,
    sharedSecretConfigured: sharedSecret,
    webhookSecretConfigured: webhookSecret,
    storekitEnabled,
    blockers,
  };
}
