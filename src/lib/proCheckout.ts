import { androidRequiresWebSubscription, openWebSubscription } from "./androidSubscription";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { type BillingFrequency, type TierId } from "../config/pricingTiers";

export type StartProCheckoutInput = {
  userId?: string | null;
  email?: string | null;
  /** Defaults to advanced (top tier / Pantheon). */
  plan?: TierId | "pantheon" | "next_level";
  frequency?: BillingFrequency;
  trialEligible?: boolean;
};

export type StartProCheckoutResult =
  | { ok: true; url: string; openedExternally?: boolean; openedOverlay?: boolean }
  | { ok: false; error: string; needsSignIn?: boolean };

function resolveTierId(plan: StartProCheckoutInput["plan"]): TierId {
  if (plan === "starter" || plan === "pro" || plan === "advanced") return plan;
  if (plan === "next_level") return "starter";
  return "advanced";
}

/** Sends the user to Pricing. Paid checkout is not offered in the app. */
export async function startProCheckout(
  input: StartProCheckoutInput = {},
): Promise<StartProCheckoutResult> {
  if (androidRequiresWebSubscription()) {
    await openWebSubscription();
    return { ok: true, url: "", openedExternally: true };
  }

  const tierId = resolveTierId(input.plan);
  const frequency = input.frequency ?? "month";
  const userId = input.userId?.trim();

  if (!userId) {
    return {
      ok: false,
      error: "Sign in to subscribe so your membership can be linked to your account.",
      needsSignIn: true,
    };
  }

  return {
    ok: true,
    url: `${SYNEXUS_PRICING_PATH}?plan=${tierId}&frequency=${frequency}`,
  };
}

export function redirectToProCheckout(url: string) {
  if (!url.trim()) return;
  window.location.href = url;
}
