import { authHeaders } from "./authSession";
import { mirrorComplimentaryNextLevelGrant, syncProTrialForUser } from "./proDemo";

export type MembershipSnapshot = {
  authenticated: boolean;
  owner: boolean;
  developer: boolean;
  tier: "free" | "next_level" | "pantheon";
  source: "owner" | "store" | "complimentary_trial" | "none";
  social: boolean;
  feeBps: number;
  feeDisclosure: string;
  trialEndsAt: string | null;
  trialEligible?: boolean;
  billingProvider?: "stripe" | "apple" | "complimentary" | null;
  cancelAtPeriodEnd?: boolean;
  currentPeriodEnd?: string | null;
  webCheckout: "disabled" | "stripe_test" | "stripe_live";
  manageSubscription?: boolean;
  verification: "live" | "unavailable";
};

export type StripeBillingStatus = {
  ok: boolean;
  configured: boolean;
  mode: "test" | "live" | "live_locked" | "unconfigured" | "invalid";
  nextLevelPriceConfigured: boolean;
  pantheonPriceConfigured: boolean;
  webhookSecretConfigured: boolean;
  missingCredentials: string[];
};

/** Restore a local mirror, or request the one-shot server complimentary Next Level grant. */
export async function ensureComplimentaryNextLevel(userId: string): Promise<"restored" | "started" | "skipped"> {
  if (!userId || userId.startsWith("demo-")) return "skipped";
  if (syncProTrialForUser(userId)) return "restored";
  try {
    const snap = await startComplimentaryTrial();
    if (snap.tier === "next_level" || snap.source === "complimentary_trial") {
      mirrorComplimentaryNextLevelGrant(userId, snap.trialEndsAt);
      return "started";
    }
  } catch {
    /* 409 already used / 503 ledger unavailable — stay free */
  }
  return "skipped";
}

const MEMBERSHIP_FETCH_TIMEOUT_MS = 15_000;

async function fetchWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = MEMBERSHIP_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("Request timed out. Please check your connection and try again.");
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export async function fetchMembership(): Promise<MembershipSnapshot> {
  const response = await fetchWithTimeout("/api/membership", { headers: await authHeaders(), cache: "no-store" });
  const body = (await response.json().catch(() => null)) as MembershipSnapshot & { error?: string };
  if (!response.ok) throw new Error(body?.error || "Membership could not be verified.");
  return body;
}

export async function startComplimentaryTrial(): Promise<MembershipSnapshot> {
  const response = await fetchWithTimeout("/api/membership/trial", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: "{}",
  });
  const body = (await response.json().catch(() => null)) as MembershipSnapshot & { error?: string };
  if (!response.ok) throw new Error(body?.error || "The trial could not be started.");
  return body;
}

export async function refreshMembershipAfterRestore(): Promise<MembershipSnapshot> {
  const response = await fetchWithTimeout("/api/membership/restore", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: "{}",
  });
  const body = (await response.json().catch(() => null)) as MembershipSnapshot & { error?: string };
  if (!response.ok) throw new Error(body?.error || "Purchases could not be restored.");
  return body;
}

export async function fetchStripeBillingStatus(): Promise<StripeBillingStatus> {
  const response = await fetchWithTimeout("/api/membership/stripe/status", { cache: "no-store" }, 10_000);
  const body = (await response.json().catch(() => null)) as StripeBillingStatus | null;
  if (!response.ok || !body) {
    return {
      ok: false,
      configured: false,
      mode: "unconfigured",
      nextLevelPriceConfigured: false,
      pantheonPriceConfigured: false,
      webhookSecretConfigured: false,
      missingCredentials: [],
    };
  }
  return body;
}

export async function startStripeCheckout(
  tier: "next_level" | "pantheon",
  platform: "web" | "ios" | "android" = "web",
): Promise<{ url: string; sessionId: string; trialApplied: boolean; mode: string }> {
  const response = await fetchWithTimeout("/api/membership/stripe/checkout", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-synexus-platform": platform,
      ...(await authHeaders()),
    },
    body: JSON.stringify({ tier }),
  });
  const body = (await response.json().catch(() => null)) as {
    url?: string;
    sessionId?: string;
    trialApplied?: boolean;
    mode?: string;
    error?: string;
    usePortal?: boolean;
  } | null;
  if (!response.ok || !body?.url || !body?.sessionId) {
    throw new Error(body?.error || "Stripe Checkout could not be started.");
  }
  return {
    url: body.url,
    sessionId: body.sessionId,
    trialApplied: Boolean(body.trialApplied),
    mode: body.mode || "test",
  };
}

export async function openStripeCustomerPortal(): Promise<{ url: string }> {
  const response = await fetchWithTimeout("/api/membership/stripe/portal", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: "{}",
  });
  const body = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!response.ok || !body?.url) {
    throw new Error(body?.error || "Customer Portal could not be opened.");
  }
  return { url: body.url };
}
