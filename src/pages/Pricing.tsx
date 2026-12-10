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
  startComplimentaryTrial,
  type MembershipSnapshot,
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

export function Pricing() {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [tierError, setTierError] = useState<string | null>(null);
  const [frequency, setFrequency] = useState<BillingFrequency>("month");
  const [userId, setUserId] = useState(() => getOperatorAuthSnapshot().userId);
  const [membership, setMembership] = useState<MembershipSnapshot | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    try {
      setTiers(readPricingTiers());
      setTierError(null);
    } catch (error) {
      setTierError(error instanceof Error ? error.message : "Pricing tiers are not configured.");
      setTiers([]);
    }
  }, []);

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

  const frequencyLabel = frequency === "month" ? "month" : "year";
  const sortedTiers = useMemo(() => tiers, [tiers]);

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
          {iosRequiresAppleIap()
            ? IOS_IAP_HINT
            : " Paid web checkout stays disabled in-app; complimentary grants and restored store entitlements still apply."}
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
              <p className="pulse-synexus-pro-promo__label">{tier.name}</p>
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
            </div>
          </div>
        );
      })}

      <section className="marketing-panel pricing-page__links">
        <button
          type="button"
          className="pulse-demo-button"
          disabled={busy || membership?.trialEligible === false}
          onClick={() => void trial()}
        >
          Try Next Level free for 30 days (no card)
        </button>
        {message ? <p>{message}</p> : null}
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
