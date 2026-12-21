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

function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

function formatPulseClock(updatedAt: number | null): string {
  if (!updatedAt) return "Waiting for feed…";
  return `Updated ${new Date(updatedAt).toLocaleTimeString()}`;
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
      <section className="home-stage" aria-label="SyNexus">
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
      </section>

      <nav className="home-rail" aria-label="SyNexus destinations">
        {communityOn ? (
          <>
            <Link className="syn-button" to={wirePath}>
              The Wire
            </Link>
            <Link className="syn-button" to={forgePath}>
              The Forge
            </Link>
          </>
        ) : null}
        <Link className="syn-button" to="/academy">
          CrYpt Academy
        </Link>
        <Link className="syn-button" to="/markets">
          Markets
        </Link>
        <Link className="syn-button" to="/wallet">
          SyN Wallet
        </Link>
        <Link className="syn-button" to="/get-burnt">
          Get Burnt
        </Link>
        <Link className="syn-button" to="/alexis">
          Alexis
        </Link>
        <Link className="syn-button" to="/trading-gateway">
          Trading Gateway
        </Link>
        <Link className="syn-button" to={SYNEXUS_PRICING_PATH}>
          Pantheon
        </Link>
        {SYN_IS_LIVE ? (
          <Link className="syn-button" to={`/token/${SYN_TOKEN_ID}`}>
            SYN
          </Link>
        ) : null}
      </nav>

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
              {formatPulseClock(pulseUpdatedAt)}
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
