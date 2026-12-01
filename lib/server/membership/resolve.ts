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
  webCheckout: "disabled";
  manageSubscription: boolean;
  verification: "live" | "unavailable";
};

const FEE_DISCLOSURE_PAID =
  "SyNexus charges its own swap fee on top of the quote. Solana network fees and fees charged by other venues still apply, and SyNexus does not keep those.";
const FEE_DISCLOSURE_NONE =
  "SyNexus charges no swap fee on this membership. Solana network fees and fees charged by other venues still apply, and SyNexus does not keep those.";

function snapshot(
  partial: Omit<
    MembershipSnapshot,
    "feeDisclosure" | "webCheckout" | "developer" | "social" | "feeBps" | "manageSubscription" | "trialEligible"
  > & {
    developer?: boolean;
    trialEligible?: boolean;
    manageSubscription?: boolean;
    webCheckout?: "disabled";
  },
  _env: Env,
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
    webCheckout: "disabled",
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

  if (resolvedSource === "complimentary_trial" || (ledgerActive && (pantheon || nextLevel))) {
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
          : record?.storeExpiresAt ?? null,
      storeProductId: record?.storeProductId ?? null,
      storeStatus: record?.storeStatus ?? null,
      verification: ledgerKnown ? "live" : "unavailable",
      trialEligible,
      manageSubscription: false,
    },
    env,
  );
}
