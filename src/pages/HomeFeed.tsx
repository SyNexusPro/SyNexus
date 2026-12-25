import { useState, useEffect } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { ShouldIBuyPanel } from "../components/ShouldIBuyPanel";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import { useAppIsActive } from "../hooks/useAppIsActive";
import { useOracleMarketFeed } from "../lib/useOracleMarketFeed";
import { usePulseBoard } from "../lib/usePulseBoard";
import { isNativeAndroid } from "../lib/bootExperience";
import { sampleTokens } from "../data/tokens";
import { EnterSynexusButton } from "../community/EnterSynexusButton";
import { useHeraWakeWordSetting } from "../hooks/useHeraWakeWordSetting";
import { openOracleLogin, openTitanChat } from "../lib/openOracleLogin";
import { getOperatorAuthSnapshot, subscribeOperatorAuth } from "../lib/operatorAuthStore";
import { COMMUNITY_PATH, isCommunityEnabled } from "../config/community";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { SYN_IS_LIVE, SYN_TOKEN_ID } from "../config/synToken";
import { formatPrice } from "../community/utils/format";
import { TitanAiBrandSignature } from "../components/TitanAiBrandSignature";
import { formatPulseClock } from "../lib/pulseClock";
import { CRYPT_ACADEMY_NAME } from "../lib/hera/awakening/types";
import { formatTierPrice, readPricingTiers } from "../config/pricingTiers";
import "../pages/pricing.css";

function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function HomeFeed() {
  const { isSimple } = useSynexusUIMode();
  const appActive = useAppIsActive();
  const nativeAndroid = isNativeAndroid();
  const { enabled: listenEnabled } = useHeraWakeWordSetting();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const scanQuery = searchParams.get("scan")?.trim() ?? "";
  const [toolsReady, setToolsReady] = useState(!nativeAndroid);
  const [signedIn, setSignedIn] = useState(() => Boolean(getOperatorAuthSnapshot().userId));

  useEffect(() => {
    return subscribeOperatorAuth(() => setSignedIn(Boolean(getOperatorAuthSnapshot().userId)));
  }, []);

  useEffect(() => {
    function scrollToScan() {
      const hash = location.hash || window.location.hash;
      if (hash !== "#synscan" && hash !== "#scan") return;
      document.getElementById("synscan")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    scrollToScan();
    window.addEventListener("hashchange", scrollToScan);
    return () => window.removeEventListener("hashchange", scrollToScan);
  }, [location.hash, location.key, searchParams]);

  useEffect(() => {
    if (!nativeAndroid) return;
    let cancelled = false;
    const arm = () => {
      if (!cancelled) setToolsReady(true);
    };
    const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number })
      .requestIdleCallback;
    let idleId = 0;
    let timeoutId = 0;
    if (typeof ric === "function") {
      idleId = ric(arm, { timeout: 1200 });
    } else {
      timeoutId = window.setTimeout(arm, 700);
    }
    return () => {
      cancelled = true;
      if (idleId && "cancelIdleCallback" in window) {
        (window as Window & { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback?.(idleId);
      }
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [nativeAndroid]);

  const { tokens: feedTokens } = useOracleMarketFeed({
    enabled: appActive && toolsReady,
    intervalMs: nativeAndroid ? 120_000 : 90_000,
  });
  // SynScan pool — do not expand or reshape this for Pulse.
  const allTokens = feedTokens.length ? feedTokens : sampleTokens;
  const { rows: pulseRows, loading: pulseLoading, updatedAt: pulseUpdatedAt } = usePulseBoard(
    appActive && toolsReady,
  );
  const communityOn = isCommunityEnabled();
  const wirePath = COMMUNITY_PATH;
  const forgePath = `${COMMUNITY_PATH}?section=forge`;
  const membershipTiers = readPricingTiers();

  function openScan() {
    const node = document.getElementById("synscan");
    if (node) {
      window.history.replaceState(null, "", "#synscan");
      node.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    window.location.hash = "synscan";
  }

  return (
    <div className={`page page--command syn-command-center home-desk${isSimple ? " page--easy" : ""}`}>
      <section className="home-stage home-stage--hera" aria-label="SyNexus">
        <div className="syn-pricing__hera-wrap" aria-hidden="true">
          <img
            className="syn-pricing__hera-img"
            src="/hera/hera-face.jpg?v=holo-v2"
            alt=""
            draggable={false}
          />
          <div className="syn-pricing__hera-aura" />
        </div>
        <header className="syn-hero" data-tour="welcome-brand">
          <TitanAiBrandSignature size="hero" className="syn-hero__titan-brand" />
          <img className="syn-hero__logo" src="/synexus-brand-mark.png" alt="SyNexus" draggable={false} />
          <h1 className="visually-hidden">SyNexus · Intelligence Beyond Limits</h1>
          <p className="syn-hero__support">The next generation of crypto intelligence.</p>
          <div className="home-stage__cta">
            <button type="button" className="syn-button" onClick={() => openTitanChat()}>
              Talk to Hera
            </button>
            <button type="button" className="syn-button" onClick={openScan}>
              SynScan
            </button>
            {!signedIn ? (
              <button type="button" className="syn-button" onClick={() => openOracleLogin()}>
                Sign In / Sign Up
              </button>
            ) : null}
          </div>
          {communityOn && listenEnabled && !nativeAndroid ? <EnterSynexusButton /> : null}
        </header>
        <section className="home-membership" aria-label="Membership tiers">
          {membershipTiers.map((tier) => {
            const monthly = formatTierPrice(tier.priceUsd.month);
            return (
              <Link
                key={tier.id}
                className={`home-membership__card${tier.membership === "pantheon" ? " home-membership__card--pantheon" : " home-membership__card--next"}`}
                to={SYNEXUS_PRICING_PATH}
              >
                <span className="home-membership__name">{tier.name}</span>
                <span className="home-membership__price">
                  {monthly}
                  <small>/month</small>
                </span>
                <span className="home-membership__desc">{tier.description}</span>
                <span className="home-membership__cta">Choose {tier.name}</span>
              </Link>
            );
          })}
        </section>
      </section>

      <section className="home-command-desk" aria-labelledby="home-command-heading">
        <p className="syn-brand-subtitle" id="home-command-heading">
          Command desk
        </p>
        <p className="home-command-desk__lede">
          Titan AI — Intelligence Beyond Limits. Every core desk is one tap away.
        </p>
        <nav className="home-feature-grid" aria-label="SyNexus destinations">
          <button type="button" className="home-feature-card" onClick={() => openTitanChat()}>
            <span className="home-feature-card__kicker">Hera</span>
            <span className="home-feature-card__title">Talk to Hera</span>
            <span className="home-feature-card__body">Live conversational intelligence. Marin voice on device.</span>
          </button>
          <button type="button" className="home-feature-card" onClick={openScan}>
            <span className="home-feature-card__kicker">SynScan</span>
            <span className="home-feature-card__title">Scan a token</span>
            <span className="home-feature-card__body">Liquidity, contract risk, and scam flags — never a safety guarantee.</span>
          </button>
          <Link className="home-feature-card" to="/academy">
            <span className="home-feature-card__kicker">Education</span>
            <span className="home-feature-card__title">{CRYPT_ACADEMY_NAME}</span>
            <span className="home-feature-card__body">Cryptocurrency school with Hera as lead instructor.</span>
          </Link>
          <Link className="home-feature-card" to="/news">
            <span className="home-feature-card__kicker">Intelligence</span>
            <span className="home-feature-card__title">The Wire</span>
            <span className="home-feature-card__body">Crypto, security, and world news — live headlines, not filler.</span>
          </Link>
          <Link className="home-feature-card" to="/markets">
            <span className="home-feature-card__kicker">Markets</span>
            <span className="home-feature-card__title">Charts and tokens</span>
            <span className="home-feature-card__body">Live prices, charts, and token intelligence.</span>
          </Link>
          <Link className="home-feature-card" to="/wallet">
            <span className="home-feature-card__kicker">Wallet</span>
            <span className="home-feature-card__title">Connect wallet</span>
            <span className="home-feature-card__body">Phantom, Solflare, Backpack, Jupiter — your keys stay yours.</span>
          </Link>
          <Link className="home-feature-card" to="/alexis">
            <span className="home-feature-card__kicker">Alexis</span>
            <span className="home-feature-card__title">Myrmidon command</span>
            <span className="home-feature-card__body">Paper trading intelligence. Live trading stays hard-off.</span>
          </Link>
          <Link className="home-feature-card" to={SYNEXUS_PRICING_PATH}>
            <span className="home-feature-card__kicker">Membership</span>
            <span className="home-feature-card__title">Pantheon</span>
            <span className="home-feature-card__body">Tier access, Next Level, and Pantheon member features.</span>
          </Link>
          {communityOn ? (
            <Link className="home-feature-card" to={wirePath}>
              <span className="home-feature-card__kicker">Members</span>
              <span className="home-feature-card__title">Pantheon social</span>
              <span className="home-feature-card__body">Members-only network. Sign in with Pantheon to enter.</span>
            </Link>
          ) : null}
          {communityOn ? (
            <Link className="home-feature-card" to={forgePath}>
              <span className="home-feature-card__kicker">Members</span>
              <span className="home-feature-card__title">The Forge</span>
              <span className="home-feature-card__body">Member rooms inside the Pantheon network.</span>
            </Link>
          ) : null}
          <Link className="home-feature-card" to="/trading-gateway">
            <span className="home-feature-card__kicker">Gateway</span>
            <span className="home-feature-card__title">Trading Gateway</span>
            <span className="home-feature-card__body">Venue intel and simulated routes. No live submit.</span>
          </Link>
          <Link className="home-feature-card" to="/get-burnt">
            <span className="home-feature-card__kicker">Wallet tools</span>
            <span className="home-feature-card__title">Get Burnt</span>
            <span className="home-feature-card__body">Burn dust and reclaim rent. You sign every transaction.</span>
          </Link>
          {SYN_IS_LIVE ? (
            <Link className="home-feature-card" to={`/token/${SYN_TOKEN_ID}`}>
              <span className="home-feature-card__kicker">SYN</span>
              <span className="home-feature-card__title">SYN token</span>
              <span className="home-feature-card__body">Official SYN market page.</span>
            </Link>
          ) : null}
        </nav>
      </section>

      {/* LOCKED: SynScan — do not edit this section. */}
      <section id="synscan" className="home-synscan" aria-label="SynScan">
        {toolsReady ? (
          <ShouldIBuyPanel poolTokens={allTokens} initialScan={scanQuery} synscan />
        ) : (
          <p className="home-command-tools__loading" role="status">
            Loading SynScan…
          </p>
        )}
      </section>

      <section className="home-pulse" aria-label="Market pulse">
        <div className="home-pulse__head">
          <div>
            <p className="syn-brand-subtitle">Pulse</p>
            <p className="home-pulse__meta">
              Top {pulseRows.length || 100} · minute prices · tap for coin profile + charts
            </p>
          </div>
          <div className="home-pulse__head-actions">
            <span className="home-pulse__clock" role="status">
              {formatPulseClock(pulseUpdatedAt, pulseLoading)}
            </span>
            <Link to="/markets">Full charts</Link>
          </div>
        </div>
        {pulseRows.length ? (
          <ul className="home-pulse__list">
            {pulseRows.map((token) => (
              <li key={`${token.source}-${token.id}`}>
                <Link className="home-pulse__row" to={token.href}>
                  <span className="home-pulse__rank">{token.rank}</span>
                  <span className="home-pulse__name">
                    <strong>{token.symbol}</strong>
                    <small>{token.name}</small>
                  </span>
                  <span className="home-pulse__price">{formatPrice(token.priceUsd)}</span>
                  <span className={token.change24hPct >= 0 ? "syn-positive" : "syn-negative"}>
                    {formatPct(token.change24hPct)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="home-pulse__empty">{pulseLoading ? "Syncing Pulse…" : "Pulse unavailable."}</p>
        )}
      </section>

      <p className="home-desk-trust">
        Non-custodial. <Link to="/trust">Trust</Link>
      </p>
    </div>
  );
}
