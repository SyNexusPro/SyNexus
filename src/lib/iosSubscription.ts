import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";

/**
 * iOS digital membership unlocks must use Apple IAP (Guideline 3.1.1).
 * This module is the client policy surface. StoreKit purchase UI stays gated until
 * APPLE_IAP_ENABLED + App Store products + Team signing are owner-approved.
 */
export function iosRequiresAppleIap(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
}

export const IOS_IAP_PRODUCTS = {
  nextLevelMonthly: "next_level_monthly",
  pantheonMonthly: "pantheon_monthly",
} as const;

export const IOS_IAP_HINT =
  "On iPhone, Pantheon and Next Level unlock through Apple In-App Purchase. Existing membership benefits stay on your Operator account.";

export const IOS_IAP_UNAVAILABLE_HINT =
  "Apple In-App Purchase is prepared in SyNexus but not armed for live purchases yet. Complimentary grants and restored entitlements still apply. Manage subscriptions in iOS Settings → Apple ID → Subscriptions when products go live.";

export function iosIapClientEnabled(): boolean {
  return String(import.meta.env.VITE_APPLE_IAP_ENABLED || "").trim().toLowerCase() === "true";
}

/** Opens Apple's subscription management page (safe even before products exist). */
export async function openAppleSubscriptionManagement(): Promise<void> {
  const url = "https://apps.apple.com/account/subscriptions";
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
