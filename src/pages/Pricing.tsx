import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import {
  formatTierPrice,
  readPricingTiers,
  type BillingFrequency,
  type Tier,
} from "../config/pricingTiers";
import { SYNEXUS_REFUND_POLICY_PATH } from "../config/refundPolicy";
import {
  fetchMembership,
  fetchStripeBillingStatus,
  openStripeCustomerPortal,
  startComplimentaryTrial,
  startStripeCheckout,
  type MembershipSnapshot,
  type StripeBillingStatus,
} from "../lib/membershipClient";
import { openOracleLogin } from "../lib/openOracleLogin";
import { getOperatorAuthSnapshot, subscribeOperatorAuth } from "../lib/operatorAuthStore";
import {
  iosIapClientEnabled,
  iosRequiresAppleIap,
  IOS_IAP_HINT,
  IOS_IAP_UNAVAILABLE_HINT,
  openAppleSubscriptionManagement,
} from "../lib/iosSubscription";

function renderTierTitle(name: string) {
  const xIdx = name.search(/x/i);
  const idx = xIdx >= 0 ? xIdx : name.search(/t/i);
  if (idx < 0) return name;
  return (
    <>
      {name.slice(0, idx)}
      <span className="pulse-synexus-pro-promo__accent">{name[idx]}</span>
      {name.slice(idx + 1)}
    </>
  );
}

export function Pricing() {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [tierError, setTierError] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<BillingFrequency>("month");
  const [userId, setUserId] = useState(() => getOperatorAuthSnapshot().userId);
  const [membership, setMembership] = useState<MembershipSnapshot | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeBillingStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const isIosNative = iosRequiresAppleIap();

  useEffect(() => {
    try {
      setTiers(readPricingTiers());
      setTierError(null);
    } catch (error) {
      setTierError(error instanceof Error ? error.message : "Pricing tiers are not configured.");
      setTiers([]);
    }
  }, []);

  useEffect(() => {
    if (isIosNative) return;
    void fetchStripeBillingStatus()
      .then(setStripeStatus)
      .catch(() => setStripeStatus(null));
  }, [isIosNative]);

  useEffect(() => subscribeOperatorAuth(() => {
    setUserId(getOperatorAuthSnapshot().userId);
  }), []);

  useEffect(() => {
    if (!userId) {
      setMembership(null);
      return;
    }
    void fetchMembership()
      .then(setMembership)
      .catch(() => setMembership(null));
  }, [userId]);

  // Never grant access on frontend redirect alone — refresh server-verified membership from Supabase.
  useEffect(() => {
    if (isIosNative || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const state = params.get("checkout");
    if (state === "success") {
      setMessage("Checkout completed. Verifying your subscription with SyNexus servers...");
      if (userId) {
        void fetchMembership()
          .then((snap) => {
            setMembership(snap);
            if (snap.tier !== "free") {
              setMessage(`Your ${snap.tier === "pantheon" ? "Pantheon" : "Next Level"} subscription is active.`);
            } else {
              setMessage("Payment received. Waiting for Stripe webhook confirmation — refresh in a few seconds.");
            }
          })
          .catch(() => undefined);
      }
    } else if (state === "canceled") {
      setMessage("Checkout was canceled. No charge was made.");
    }
  }, [isIosNative, userId]);

  const frequencyLabel = frequency === "month" ? "month" : "year";
  const sortedTiers = useMemo(() => tiers, [tiers]);

  async function subscribeStripe(tier: "next_level" | "pantheon") {
    if (isIosNative) return;
    if (!userId) {
      openOracleLogin();
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const session = await startStripeCheckout(tier, "web");
      window.location.assign(session.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not start Stripe Checkout.");
    } finally {
      setBusy(false);
    }
  }

  async function managePortal() {
    if (isIosNative) return;
    if (!userId) {
      openOracleLogin();
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const portal = await openStripeCustomerPortal();
      window.location.assign(portal.url);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not open subscription management portal.");
    } finally {
      setBusy(false);
    }
  }

  async function trial() {
    setBusy(true);
    setMessage("");
    try {
      await startComplimentaryTrial();
      setMessage("Your complimentary Next Level grant is active when eligible (one per account).");
      const next = await fetchMembership();
      setMembership(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The complimentary grant could not be started.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page pricing-page">
      <section className="page__intro">
        <h1 className="page__headline">Pick what fits</h1>
        <p className="page__lede">
          Next Level is $10/month. Pantheon is $20/month and includes the members-only social network plus Alexis
          (paper/simulation; live trading stays hard-off). Next Level Priority is a Next Level entitlement for
          deeper Hera access — it does not include social or Alexis.
          {isIosNative
            ? IOS_IAP_HINT
            : stripeStatus?.configured
              ? " Both Next Level and Pantheon include a 30-day free trial for eligible accounts (one trial per account). Cancel anytime before your trial ends to avoid recurring charges."
              : " Web Stripe checkout activates once subscription Price IDs are configured; complimentary grants and restored entitlements still apply."}
        </p>
        {iosRequiresAppleIap() ? (
          <p className="page__lede">
            {iosIapClientEnabled()
              ? "Apple In-App Purchase is armed for this build."
              : IOS_IAP_UNAVAILABLE_HINT}{" "}
            <button type="button" className="pricing-page__signin" onClick={() => void openAppleSubscriptionManagement()}>
              Manage Apple subscriptions
            </button>
          </p>
        ) : null}
        {!userId ? (
          <p className="page__lede">
            <button type="button" className="pricing-page__signin" onClick={() => openOracleLogin()}>
              Sign in
            </button>{" "}
            to use the complimentary grant when you are eligible.
          </p>
        ) : null}
      </section>

      {tierError ? (
        <p className="page__lede" role="alert">
          {tierError}
        </p>
      ) : null}

      <div className="pricing-page__toggle" role="group" aria-label="Billing frequency">
        <button
          type="button"
          className={frequency === "month" ? "pricing-page__toggle-btn is-active" : "pricing-page__toggle-btn"}
          onClick={() => setFrequency("month")}
        >
          Monthly
        </button>
        <button
          type="button"
          className={frequency === "year" ? "pricing-page__toggle-btn is-active" : "pricing-page__toggle-btn"}
          onClick={() => setFrequency("year")}
        >
          Yearly
        </button>
      </div>

      {sortedTiers.map((tier) => {
        const formatted = formatTierPrice(tier.priceUsd[frequency]);
        return (
          <div
            className={`pulse-card pulse-synexus-pro-wrap pricing-page__sheet${tier.featured ? " pricing-page__sheet--featured" : ""}`}
            key={tier.id}
          >
            <div className="pulse-synexus-pro-promo">
              <div className="pulse-synexus-pro-promo__honeycomb" aria-hidden />
              <p className="pulse-synexus-pro-promo__label">{renderTierTitle(tier.name)}</p>
              <p className="pulse-synexus-pro-promo__price">
                {formatted}
                {tier.priceUsd[frequency] != null ? (
                  <span className="pricing-page__per">/{frequencyLabel}</span>
                ) : null}
              </p>
              <p className="pulse-synexus-pro-promo__body">{tier.description}</p>
              <ul className="pulse-synexus-pro-promo__bullets">
                {tier.features.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              {!isIosNative && (tier.id === "starter" || tier.id === "advanced") && stripeStatus?.configured ? (
                <div style={{ marginTop: "1rem" }}>
                  <button
                    type="button"
                    className="pulse-demo-button"
                    disabled={busy}
                    onClick={() => void subscribeStripe(tier.membership)}
                  >
                    {membership?.tier === tier.membership && membership?.source === "store"
                      ? `Current Plan (${tier.name})`
                      : membership?.trialEligible === false
                        ? `Subscribe to ${tier.name} ($${tier.priceUsd.month}/mo)`
                        : `Start 30-Day Free Trial — ${tier.name}`}
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        );
      })}

      <section className="marketing-panel pricing-page__links">
        {!isIosNative && membership?.manageSubscription ? (
          <button
            type="button"
            className="pulse-demo-button"
            disabled={busy}
            onClick={() => void managePortal()}
            style={{ marginRight: "0.75rem" }}
          >
            Manage Subscription (Upgrade / Cancel / Billing)
          </button>
        ) : null}
        <button
          type="button"
          className="pulse-demo-button"
          disabled={busy || membership?.trialEligible === false}
          onClick={() => void trial()}
        >
          Try Next Level free for 30 days (no card)
        </button>
        {message ? <p>{message}</p> : null}
        {!isIosNative ? (
          <p className="page__lede" style={{ fontSize: "0.85rem", opacity: 0.85, marginTop: "0.75rem" }}>
            Billing terms: Eligible accounts receive one 30-day free trial. After the 30-day trial expires, your
            subscription automatically renews at $10/month (Next Level) or $20/month (Pantheon) until canceled.
            Upgrade, downgrade, update payment methods, or cancel anytime via Manage Subscription. Paid access is
            activated only after verified Stripe server confirmation.
          </p>
        ) : null}
        <p>
          <Link to="/faq">FAQ</Link>
          {" · "}
          <Link to={SYNEXUS_REFUND_POLICY_PATH}>Refund Policy</Link>
          {" · "}
          <Link to="/terms">Terms</Link>
          {" · "}
          <Link to="/markets">Markets</Link>
        </p>
      </section>
    </div>
  );
}

export { SYNEXUS_PRICING_PATH };
