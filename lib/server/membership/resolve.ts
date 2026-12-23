import type { IncomingMessage } from "node:http";
import { resolveTitanAuthPlan } from "../titan/authPlan.js";
import {
  complimentaryTrialActive,
  developerAccessAllowed,
  membershipFeeBps,
  pickMembershipTier,
  productTier,
  profilePlanForTier,
  socialNetworkAllowed,
  type MembershipTier,
} from "./policy.js";
import { readMembershipRecord, storeStatusGrantsAccess, syncProfilePlan, trialEndsAt } from "./store.js";
import { stripeReadiness } from "./stripeBilling.js";

type Env = Record<string, string | undefined>;

export type MembershipSnapshot = {
  userId: string | null;
  authenticated: boolean;
  owner: boolean;
  developer: boolean;
  tier: MembershipTier;
  source: "owner" | "store" | "complimentary_trial" | "none";
  social: boolean;
  feeBps: number;
  feeDisclosure: string;
  trialEndsAt: string | null;
  trialEligible: boolean;
  storeProductId: string | null;
  storeStatus: string | null;
  billingProvider: "stripe" | "apple" | "complimentary" | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: string | null;
  webCheckout: "disabled" | "stripe_test" | "stripe_live";
  manageSubscription: boolean;
  verification: "live" | "unavailable";
};

const FEE_DISCLOSURE_PAID =
  "SyNexus charges its own swap fee on top of the quote. Solana network fees and fees charged by other venues still apply, and SyNexus does not keep those.";
const FEE_DISCLOSURE_NONE =
  "SyNexus charges no swap fee on this membership. Solana network fees and fees charged by other venues still apply, and SyNexus does not keep those.";

function resolveWebCheckoutMode(env: Env): MembershipSnapshot["webCheckout"] {
  const ready = stripeReadiness(env);
  if (!ready.configured) return "disabled";
  return ready.mode === "live" ? "stripe_live" : "stripe_test";
}

function snapshot(
  partial: Omit<
    MembershipSnapshot,
    | "feeDisclosure"
    | "webCheckout"
    | "developer"
    | "social"
    | "feeBps"
    | "manageSubscription"
    | "trialEligible"
    | "billingProvider"
    | "cancelAtPeriodEnd"
    | "currentPeriodEnd"
  > & {
    developer?: boolean;
    trialEligible?: boolean;
    manageSubscription?: boolean;
    billingProvider?: "stripe" | "apple" | "complimentary" | null;
    cancelAtPeriodEnd?: boolean;
    currentPeriodEnd?: string | null;
    webCheckout?: MembershipSnapshot["webCheckout"];
  },
  env: Env,
): MembershipSnapshot {
  const owner = partial.owner;
  return {
    ...partial,
    developer: developerAccessAllowed(owner),
    social: socialNetworkAllowed(partial.tier, owner),
    feeBps: membershipFeeBps(partial.tier, owner),
    feeDisclosure: membershipFeeBps(partial.tier, owner) === 0 ? FEE_DISCLOSURE_NONE : FEE_DISCLOSURE_PAID,
    trialEligible: partial.trialEligible ?? false,
    manageSubscription: partial.manageSubscription ?? false,
    billingProvider: partial.billingProvider ?? null,
    cancelAtPeriodEnd: partial.cancelAtPeriodEnd ?? false,
    currentPeriodEnd: partial.currentPeriodEnd ?? null,
    webCheckout: partial.webCheckout ?? resolveWebCheckoutMode(env),
  };
}

export async function resolveMembership(req: IncomingMessage, env: Env, now = Date.now()): Promise<MembershipSnapshot> {
  const auth = await resolveTitanAuthPlan(req, env);
  if (auth.owner) {
    if (auth.userId) await syncProfilePlan(env, auth.userId, profilePlanForTier("pantheon", true));
    return snapshot(
      {
        userId: auth.userId,
        authenticated: true,
        owner: true,
        tier: "pantheon",
        source: "owner",
        trialEndsAt: null,
        storeProductId: null,
        storeStatus: "owner",
        verification: "live",
        trialEligible: false,
      },
      env,
    );
  }
  if (!auth.authenticated || !auth.userId) {
    return snapshot(
      {
        userId: null,
        authenticated: false,
        owner: false,
        tier: "free",
        source: "none",
        trialEndsAt: null,
        storeProductId: null,
        storeStatus: null,
        verification: "live",
        trialEligible: false,
      },
      env,
    );
  }

  const record = await readMembershipRecord(env, auth.userId);
  const ledgerKnown = record !== null;

  const ledgerActive = storeStatusGrantsAccess(record?.storeStatus, record?.storeExpiresAt ?? null, now);
  const ledgerTier = ledgerActive ? productTier(record?.storeProductId) : null;
  const pantheon = ledgerTier === "pantheon";
  const nextLevel = ledgerTier === "next_level";

  const complimentary = complimentaryTrialActive(record?.trialStartedAt ?? null, record?.trialUsed ?? false, now);
  const trial = complimentary && !pantheon && !nextLevel;
  const tier = pickMembershipTier({ owner: false, pantheon, nextLevel, trial });

  let resolvedSource: MembershipSnapshot["source"] = "none";
  if (pantheon || nextLevel) {
    resolvedSource = "store";
  } else if (trial) {
    resolvedSource = "complimentary_trial";
  }

  if (ledgerKnown) {
    await syncProfilePlan(env, auth.userId, profilePlanForTier(tier, false));
  }

  const trialEligible = !(record?.trialUsed || pantheon || nextLevel || complimentary);

  return snapshot(
    {
      userId: auth.userId,
      authenticated: true,
      owner: false,
      tier,
      source: resolvedSource,
      trialEndsAt:
        resolvedSource === "complimentary_trial"
          ? trialEndsAt(record?.trialStartedAt ?? null)
          : record?.storeExpiresAt ?? record?.currentPeriodEnd ?? null,
      storeProductId: record?.storeProductId ?? null,
      storeStatus: record?.storeStatus ?? null,
      billingProvider:
        record?.billingProvider ??
        (resolvedSource === "complimentary_trial" ? "complimentary" : null),
      cancelAtPeriodEnd: record?.cancelAtPeriodEnd ?? false,
      currentPeriodEnd: record?.currentPeriodEnd ?? record?.storeExpiresAt ?? null,
      verification: ledgerKnown ? "live" : "unavailable",
      trialEligible,
      manageSubscription: Boolean(record?.stripeCustomerId),
    },
    env,
  );
}
