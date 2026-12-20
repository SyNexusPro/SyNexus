import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  SYNEXUS_BRAND_NAME,
  SYNEXUS_PURPLE_X_SRC,
  SYNEXUS_WORDMARK_SRC,
  TITAN_AI_BRAND_NAME,
  TITAN_AI_BRAND_SLOGAN,
} from "../config/brand";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import {
  formatTierPrice,
  NEXT_LEVEL_PRIORITY_BENEFITS,
  readPricingTiers,
  type BillingFrequency,
  type Tier,
} from "../config/pricingTiers";
import { SYNEXUS_REFUND_POLICY_PATH } from "../config/refundPolicy";
import {
  fetchMembership,
  fetchStripeBillingStatus,
  openStripeCustomerPortal,
  refreshMembershipAfterRestore,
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
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import "./pricing.css";

function PantheonCrownSvg() {
  return (
    <svg viewBox="0 0 96 54" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="crownMetal" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="48%" stopColor="#C0C0C0" />
          <stop offset="100%" stopColor="#8B00FF" />
        </linearGradient>
      </defs>
      <path
        d="M14 42 L8 18 L30 28 L48 8 L66 28 L88 18 L82 42 Z"
        fill="url(#crownMetal)"
        stroke="#FFFFFF"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="14" y="42" width="68" height="7" rx="2" fill="#8B00FF" stroke="#FFFFFF" strokeWidth="1.5" />
      <circle cx="48" cy="7" r="3.5" fill="#FFFFFF" />
      <circle cx="8" cy="17" r="2.8" fill="#FFFFFF" />
      <circle cx="88" cy="17" r="2.8" fill="#FFFFFF" />
      <path d="M48 18 L53 28 L48 34 L43 28 Z" fill="#FFFFFF" fillOpacity="0.9" />
    </svg>
  );
}

function LaurelSvg({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`syn-tier__laurel${side === "right" ? " syn-tier__laurel--right" : ""}`}
      viewBox="0 0 56 96"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`laurel-${side}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="60%" stopColor="#C0C0C0" />
          <stop offset="100%" stopColor="#8B00FF" />
        </linearGradient>
      </defs>
      <path
        d="M44 88 C22 76 14 54 18 28 C20 18 26 10 34 6"
        stroke={`url(#laurel-${side})`}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <g fill={`url(#laurel-${side})`} stroke="#FFFFFF" strokeOpacity="0.55" strokeWidth="0.8">
        <path d="M24 14 C14 10 10 16 14 23 C20 22 24 18 24 14 Z" />
        <path d="M18 26 C8 24 5 31 11 37 C17 35 20 31 18 26 Z" />
        <path d="M16 40 C6 40 5 48 12 52 C18 49 19 44 16 40 Z" />
        <path d="M19 54 C9 56 9 64 17 67 C22 63 23 58 19 54 Z" />
        <path d="M26 68 C17 72 19 80 28 80 C32 76 31 71 26 68 Z" />
        <path d="M25 22 C33 17 38 22 34 29 C28 28 25 26 25 22 Z" />
        <path d="M22 36 C31 33 35 39 30 45 C25 43 22 40 22 36 Z" />
        <path d="M23 50 C32 49 36 55 30 60 C25 58 23 54 23 50 Z" />
        <path d="M29 63 C38 63 41 70 34 74 C29 71 28 67 29 63 Z" />
      </g>
    </svg>
  );
}

function FeatureIcon({ kind }: { kind: string }) {
  switch (kind) {
    case "chat":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H9l-5 4V6z" />
          <path d="M8 9h8M8 13h5" />
        </svg>
      );
    case "reticle":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="3.2" />
          <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
        </svg>
      );
    case "wallet":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="6" width="18" height="13" rx="2.5" />
          <path d="M3 10h18M15 14h3" />
        </svg>
      );
    case "chart":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19V5M4 19h16" />
          <path d="M7 15l4-4 3 2.5L19 8" />
          <path d="M15.5 8H19v3.5" />
        </svg>
      );
    case "shield":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l7 3v5.5c0 4.6-3 8.1-7 9.5-4-1.4-7-4.9-7-9.5V6l7-3z" />
          <path d="M9.2 12.2l2 2 3.8-4" />
        </svg>
      );
    case "user-plus":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="9.5" r="2.6" />
          <path d="M7.5 17.5a5 5 0 0 1 9 0" />
        </svg>
      );
    case "community":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="9" cy="9" r="3" />
          <circle cx="16.5" cy="10" r="2.3" />
          <path d="M3.5 18.5a5.5 5.5 0 0 1 11 0M14.5 18.5a4 4 0 0 1 6 0" />
        </svg>
      );
    case "bolt":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M13 2L4.5 13.5H12L11 22l8.5-11.5H12L13 2z" />
        </svg>
      );
    case "layers":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 3l9 4.5-9 4.5-9-4.5L12 3z" />
          <path d="M3 12.5L12 17l9-4.5M3 16.5L12 21l9-4.5" />
        </svg>
      );
    case "link":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 13.5a4.5 4.5 0 0 0 6.4 0l2.1-2.1a4.5 4.5 0 0 0-6.4-6.4l-1.2 1.2" />
          <path d="M14 10.5a4.5 4.5 0 0 0-6.4 0l-2.1 2.1a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
        </svg>
      );
    case "calendar":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M16 3v4M8 3v4M3 10h18" />
        </svg>
      );
    case "nocard":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9.5" />
          <rect x="6.5" y="9" width="11" height="6.5" rx="1.2" />
          <path d="M5.5 5.5l13 13" />
        </svg>
      );
    case "clock":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3.5 2" />
        </svg>
      );
    case "home":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 10.5L12 4l8 6.5V20h-5.5v-5.5h-5V20H4v-9.5z" />
        </svg>
      );
    case "bars":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 19v-5M10 19V9M15 19v-7M20 19V5" />
        </svg>
      );
    case "news":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <path d="M8 9h8M8 13h8M8 17h5" />
        </svg>
      );
    case "settings":
      return (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z" />
        </svg>
      );
    default:
      return null;
  }
}

const NEXT_LEVEL_ICONS = ["chat", "reticle", "wallet", "chart", "shield"] as const;
const PANTHEON_ICONS = ["user-plus", "community", "bolt", "layers", "link"] as const;

export function Pricing() {
  const [tiers, setTiers] = useState<Tier[]>([]);
  const [tierError, setTierError] = useState<string | null>(null);
  const frequency: BillingFrequency = "month";
  const [userId, setUserId] = useState(() => getOperatorAuthSnapshot().userId);
  const [membership, setMembership] = useState<MembershipSnapshot | null>(null);
  const [stripeStatus, setStripeStatus] = useState<StripeBillingStatus | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const isIosNative = iosRequiresAppleIap();
  const { mode, setMode } = useSynexusUIMode();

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
    let cancelled = false;
    void fetchStripeBillingStatus()
      .then((status) => {
        if (!cancelled) setStripeStatus(status);
      })
      .catch(() => {
        if (!cancelled) setStripeStatus(null);
      });
    return () => {
      cancelled = true;
    };
  }, [isIosNative]);

  useEffect(
    () =>
      subscribeOperatorAuth(() => {
        setUserId(getOperatorAuthSnapshot().userId);
      }),
    [],
  );

  useEffect(() => {
    if (!userId) {
      setMembership(null);
      return;
    }
    let cancelled = false;
    void fetchMembership()
      .then((snap) => {
        if (!cancelled) setMembership(snap);
      })
      .catch(() => {
        if (!cancelled) setMembership(null);
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Never grant access on frontend redirect alone — refresh server-verified membership from Supabase.
  useEffect(() => {
    if (isIosNative || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const state = params.get("checkout");
    let cancelled = false;
    if (state === "success") {
      setMessage("Checkout completed. Verifying your subscription with SyNexus servers...");
      if (userId) {
        void fetchMembership()
          .then((snap) => {
            if (cancelled) return;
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
    return () => {
      cancelled = true;
    };
  }, [isIosNative, userId]);

  const frequencyLabel = frequency === "month" ? "MONTH" : "YEAR";
  const nextLevelTier = useMemo(() => tiers.find((t) => t.membership === "next_level") ?? tiers[0], [tiers]);
  const pantheonTier = useMemo(() => tiers.find((t) => t.membership === "pantheon") ?? tiers[1], [tiers]);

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
    if (!userId) {
      openOracleLogin();
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      await startComplimentaryTrial();
      setMessage("Your 30-day complimentary Next Level trial is active (one per account, no card required).");
      const next = await fetchMembership();
      setMembership(next);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The complimentary grant could not be started.");
    } finally {
      setBusy(false);
    }
  }

  async function restoreIosPurchases() {
    if (!userId) {
      openOracleLogin();
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      const next = await refreshMembershipAfterRestore();
      setMembership(next);
      setMessage(
        next.tier !== "free"
          ? `Restored ${next.tier === "pantheon" ? "Pantheon" : "Next Level"} access on your account.`
          : "No active store subscription was found for this account yet.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not restore purchases right now.");
    } finally {
      setBusy(false);
    }
  }

  function handleTierCta(tier: Tier) {
    if (busy) return;
    if (isIosNative) {
      if (!iosIapClientEnabled()) {
        void restoreIosPurchases();
        return;
      }
      void openAppleSubscriptionManagement();
      return;
    }
    if (stripeStatus?.configured) {
      void subscribeStripe(tier.membership);
      return;
    }
    if (tier.membership === "next_level") {
      void trial();
      return;
    }
    if (!userId) {
      openOracleLogin();
      return;
    }
    setMessage(
      "Pantheon Stripe checkout activates once web subscription Price IDs are configured. You can start the 30-day complimentary Next Level trial now.",
    );
  }

  function ctaHeadlineFor(tier: Tier): string {
    if (membership?.tier === tier.membership && membership?.source === "store") {
      return "CURRENT PLAN";
    }
    if (isIosNative && !iosIapClientEnabled()) {
      return "RESTORE PURCHASES";
    }
    if (stripeStatus?.configured && membership?.trialEligible === false) {
      const price = tier.priceUsd[frequency];
      return `SUBSCRIBE — ${formatTierPrice(price)}/${frequency === "month" ? "MO" : "YR"}`;
    }
    return "START 30-DAY FREE TRIAL";
  }

  const orderedTiers = [nextLevelTier, pantheonTier].filter((t): t is Tier => Boolean(t));

  return (
    <div className="syn-pricing">
      <div className="syn-pricing__bg" aria-hidden="true" />

      <div className="syn-pricing__frame">
        {/* ── Hero Header ── */}
        <header className="syn-pricing__hero">
          <div className="syn-pricing__hera-wrap" aria-hidden="true">
            <img
              className="syn-pricing__hera-img"
              src="/hera/hera-face.jpg?v=holo-v2"
              alt=""
              draggable={false}
            />
            <div className="syn-pricing__hera-aura" />
          </div>

          <div className="syn-pricing__corner-x" aria-hidden="true">
            <img
              className="syn-pricing__corner-x-img"
              src={SYNEXUS_PURPLE_X_SRC}
              alt=""
              draggable={false}
            />
          </div>

          <div className="syn-pricing__brand">
            <p className="syn-pricing__titan-eyebrow">{TITAN_AI_BRAND_NAME.toUpperCase()}</p>
            <div className="syn-pricing__wordmark">
              <img
                className="syn-pricing__wordmark-img"
                src={SYNEXUS_WORDMARK_SRC}
                alt={SYNEXUS_BRAND_NAME}
                draggable={false}
              />
            </div>
            <p className="syn-pricing__tagline">{TITAN_AI_BRAND_SLOGAN}™</p>
            <div className="syn-pricing__beam" aria-hidden="true" />
          </div>

          <div className="syn-pricing__mode-row">
            <div className="syn-pricing__mode-pill" role="group" aria-label="Experience level">
              <button
                type="button"
                className={`syn-pricing__mode-btn${mode === "simple" ? " is-active" : ""}`}
                aria-pressed={mode === "simple"}
                onClick={() => setMode("simple")}
              >
                Easy
              </button>
              <button
                type="button"
                className={`syn-pricing__mode-btn${mode === "advanced" ? " is-active" : ""}`}
                aria-pressed={mode === "advanced"}
                onClick={() => setMode("advanced")}
              >
                Advanced
              </button>
            </div>
          </div>

          <div className="syn-pricing__headline-block">
            <h1 className="syn-pricing__headline">CHOOSE YOUR ACCESS</h1>
            <div className="syn-pricing__subhead-row">
              <span className="syn-pricing__subhead-line" aria-hidden="true" />
              <p className="syn-pricing__subhead">PICK THE TIER THAT FITS YOU</p>
              <span className="syn-pricing__subhead-line syn-pricing__subhead-line--right" aria-hidden="true" />
            </div>
          </div>
        </header>

        {tierError ? (
          <p className="syn-pricing__status" role="alert">
            {tierError}
          </p>
        ) : null}

        {/* ── Two Angular Beveled Membership Panels ── */}
        <section className="syn-pricing__grid" aria-label="Membership tiers">
          {orderedTiers.map((tier) => {
            const isPantheon = tier.membership === "pantheon";
            const icons = isPantheon ? PANTHEON_ICONS : NEXT_LEVEL_ICONS;
            const formatted = formatTierPrice(tier.priceUsd[frequency]);
            const priorityItems = tier.priorityFeatures ?? (isPantheon ? [] : [...NEXT_LEVEL_PRIORITY_BENEFITS]);

            return (
              <article
                key={tier.id}
                className={`syn-tier${isPantheon ? " syn-tier--pantheon" : " syn-tier--next-level"}`}
              >
                {isPantheon ? (
                  <div className="syn-tier__crown-crest" aria-hidden="true">
                    <PantheonCrownSvg />
                  </div>
                ) : null}

                <div className="syn-tier__shell">
                  <div className="syn-tier__inner">
                    <div className="syn-tier__header">
                      <div className="syn-tier__header-lockup">
                        {isPantheon ? <LaurelSvg side="left" /> : null}
                        <div className="syn-tier__title-col">
                          <h2 className="syn-tier__name">{tier.name}</h2>
                          <p className="syn-tier__price-row">
                            <span className="syn-tier__price">{formatted}</span>
                            <span className="syn-tier__period">/{frequencyLabel}</span>
                          </p>
                        </div>
                        {isPantheon ? <LaurelSvg side="right" /> : null}
                      </div>
                    </div>

                    <p className="syn-tier__desc">{tier.description}</p>

                    <ul className="syn-tier__list">
                      {tier.features.map((item, idx) => (
                        <li
                          key={item}
                          className={`syn-tier__item${isPantheon && idx === 0 ? " syn-tier__item--lead" : ""}`}
                        >
                          <span className="syn-tier__icon" aria-hidden="true">
                            <FeatureIcon kind={icons[idx] ?? "shield"} />
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>

                    {!isPantheon && priorityItems.length > 0 ? (
                      <div className="syn-tier__priority-shell">
                        <div className="syn-tier__priority">
                          <div className="syn-tier__priority-head">
                            <span className="syn-tier__priority-crown" aria-hidden="true">
                              <PantheonCrownSvg />
                            </span>
                            <h3 className="syn-tier__priority-title">NEXT LEVEL PRIORITY</h3>
                          </div>
                          <ul className="syn-tier__priority-list">
                            {priorityItems.map((benefit) => (
                              <li key={benefit}>
                                <span className="syn-tier__check" aria-hidden="true">
                                  ✓
                                </span>
                                <span>{benefit}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    ) : null}

                    <div className="syn-tier__cta-wrap">
                      <button
                        type="button"
                        className="syn-tier__cta"
                        disabled={busy}
                        onClick={() => handleTierCta(tier)}
                      >
                        <span className="syn-tier__cta-face">
                          <span className="syn-tier__cta-main">{ctaHeadlineFor(tier)}</span>
                          <span className="syn-tier__cta-sub">{tier.name.toUpperCase()}</span>
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </section>

        {/* ── Three-Column Trial Conditions Strip ── */}
        <section className="syn-pricing__strip-shell" aria-label="Trial conditions">
          <div className="syn-pricing__strip">
            <div className="syn-pricing__strip-item">
              <span className="syn-pricing__strip-icon" aria-hidden="true">
                <FeatureIcon kind="calendar" />
              </span>
              <div>
                <p className="syn-pricing__strip-title">30-DAY FREE TRIAL</p>
                <p className="syn-pricing__strip-sub">Both tiers · eligible accounts</p>
              </div>
            </div>
            <div className="syn-pricing__strip-item">
              <span className="syn-pricing__strip-icon" aria-hidden="true">
                <FeatureIcon kind="nocard" />
              </span>
              <div>
                <p className="syn-pricing__strip-title">NO CARD REQUIRED</p>
                <p className="syn-pricing__strip-sub">Complimentary Next Level trial</p>
              </div>
            </div>
            <div className="syn-pricing__strip-item">
              <span className="syn-pricing__strip-icon" aria-hidden="true">
                <FeatureIcon kind="clock" />
              </span>
              <div>
                <p className="syn-pricing__strip-title">CANCEL ANYTIME</p>
                <p className="syn-pricing__strip-sub">Before your trial ends</p>
              </div>
            </div>
          </div>
        </section>

        {/* ── Functional Controls, Status & Verified Billing Disclosures ── */}
        <section className="syn-pricing__meta" aria-label="Billing options and terms">
          <div className="syn-pricing__controls">
            <div className="syn-pricing__freq" role="status" aria-label="Billing frequency">
              <span className="syn-pricing__freq-btn is-active">Monthly Billing</span>
            </div>

            {!userId ? (
              <button type="button" className="syn-pricing__action-btn" onClick={() => openOracleLogin()}>
                Sign in to start trial
              </button>
            ) : null}

            {!isIosNative && membership?.manageSubscription ? (
              <button
                type="button"
                className="syn-pricing__action-btn"
                disabled={busy}
                onClick={() => void managePortal()}
              >
                Manage Subscription
              </button>
            ) : null}

            {isIosNative ? (
              <>
                <button
                  type="button"
                  className="syn-pricing__action-btn"
                  disabled={busy}
                  onClick={() => void restoreIosPurchases()}
                >
                  Restore Purchases
                </button>
                <button
                  type="button"
                  className="syn-pricing__action-btn"
                  onClick={() => void openAppleSubscriptionManagement()}
                >
                  Manage Apple Subscriptions
                </button>
              </>
            ) : null}
          </div>

          {message ? (
            <p className="syn-pricing__status" role="status">
              {message}
            </p>
          ) : null}

          <p className="syn-pricing__terms">
            {isIosNative
              ? `${iosIapClientEnabled() ? "Apple In-App Purchase is armed for this build." : IOS_IAP_UNAVAILABLE_HINT} ${IOS_IAP_HINT}`
              : "Billing terms: Eligible accounts receive one 30-day free trial (no card required for the complimentary Next Level trial). Paid Stripe subscriptions automatically renew at $10/month (Next Level, including Priority benefits) or $20/month (Pantheon) until canceled. Alexis runs in paper/simulation mode — live trading stays hard-off. Paid access activates only after verified server confirmation."}
          </p>

          <p className="syn-pricing__legal">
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

      {/* ── Matching Futuristic Bottom Navigation (Pricing Page) ── */}
      <nav className="syn-pricing-nav" aria-label="Primary navigation">
        <div className="syn-pricing-nav__shell">
          <div className="syn-pricing-nav__wing syn-pricing-nav__wing--left">
            <button type="button" className="syn-pricing-nav__item" onClick={() => openOracleLogin()}>
              <span className="syn-pricing-nav__icon" aria-hidden="true">
                <FeatureIcon kind="home" />
              </span>
              <span>{userId ? "Account" : "Login"}</span>
            </button>
            <Link to={{ pathname: "/", hash: "synscan" }} className="syn-pricing-nav__item">
              <span className="syn-pricing-nav__icon" aria-hidden="true">
                <FeatureIcon kind="reticle" />
              </span>
              <span>SynScan</span>
            </Link>
          </div>

          <Link to="/" className="syn-pricing-nav__center" aria-label="SyNexus Home">
            <img
              className="syn-pricing-nav__center-img"
              src={SYNEXUS_PURPLE_X_SRC}
              alt=""
              draggable={false}
            />
          </Link>

          <div className="syn-pricing-nav__wing syn-pricing-nav__wing--right">
            <Link to="/markets" className="syn-pricing-nav__item">
              <span className="syn-pricing-nav__icon" aria-hidden="true">
                <FeatureIcon kind="bars" />
              </span>
              <span>Markets</span>
            </Link>
            <Link to="/news" className="syn-pricing-nav__item">
              <span className="syn-pricing-nav__icon" aria-hidden="true">
                <FeatureIcon kind="news" />
              </span>
              <span>Wire / News</span>
            </Link>
            <Link to="/security" className="syn-pricing-nav__item">
              <span className="syn-pricing-nav__icon" aria-hidden="true">
                <FeatureIcon kind="settings" />
              </span>
              <span>Settings</span>
            </Link>
          </div>
        </div>
      </nav>
    </div>
  );
}

export { SYNEXUS_PRICING_PATH };
