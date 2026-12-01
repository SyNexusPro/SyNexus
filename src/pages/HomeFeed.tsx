import { useMemo, useState, useEffect } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ShouldIBuyPanel } from "../components/ShouldIBuyPanel";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import { useAppIsActive } from "../hooks/useAppIsActive";
import { useOracleMarketFeed } from "../lib/useOracleMarketFeed";
import { isNativeAndroid } from "../lib/bootExperience";
import { sampleTokens } from "../data/tokens";
import { EnterSynexusButton } from "../community/EnterSynexusButton";
import { useHeraWakeWordSetting } from "../hooks/useHeraWakeWordSetting";
import { openTitanChat } from "../lib/openOracleLogin";
import { COMMUNITY_PATH, isCommunityEnabled } from "../config/community";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { SYN_IS_LIVE, SYN_TOKEN_ID } from "../config/synToken";
import { formatPrice } from "../community/utils/format";

function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function HomeFeed() {
  const { isSimple } = useSynexusUIMode();
  const appActive = useAppIsActive();
  const nativeAndroid = isNativeAndroid();
  const { enabled: listenEnabled } = useHeraWakeWordSetting();
  const [searchParams] = useSearchParams();
  const scanQuery = searchParams.get("scan")?.trim() ?? "";
  const [toolsReady, setToolsReady] = useState(!nativeAndroid);

  useEffect(() => {
    function scrollToScan() {
      const hash = window.location.hash;
      if (hash !== "#synscan" && hash !== "#scan") return;
      document.getElementById("synscan")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
    scrollToScan();
    window.addEventListener("hashchange", scrollToScan);
    return () => window.removeEventListener("hashchange", scrollToScan);
  }, [searchParams]);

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

  const { tokens: feedTokens, loading: feedLoading } = useOracleMarketFeed({
    enabled: appActive && toolsReady,
    intervalMs: nativeAndroid ? 120_000 : 90_000,
  });
  const allTokens = feedTokens.length ? feedTokens : sampleTokens;
  const pulse = useMemo(
    () =>
      allTokens
        .slice()
        .sort((a, b) => Math.abs(b.change24hPct) - Math.abs(a.change24hPct))
        .slice(0, 3),
    [allTokens],
  );
  const communityOn = isCommunityEnabled();
  const wirePath = communityOn ? COMMUNITY_PATH : "/hub";
  const forgePath = communityOn ? `${COMMUNITY_PATH}?section=forge` : "/hub";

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
          <p className="syn-hero__powered">Powered by Titan AI</p>
          <img className="syn-hero__logo" src="/synexus-brand-mark.png" alt="SyNexus" draggable={false} />
          <h1 className="syn-hero__headline">Intelligence Beyond Limits.</h1>
          <p className="syn-hero__support">The next generation of crypto intelligence.</p>
          <div className="home-stage__cta">
            <button type="button" className="syn-button" onClick={() => openTitanChat()}>
              Talk to Hera
            </button>
            <button type="button" className="syn-button" onClick={openScan}>
              SyNScan
            </button>
          </div>
          {listenEnabled && !nativeAndroid ? <EnterSynexusButton /> : null}
        </header>
      </section>

      <nav className="home-rail" aria-label="SyNexus destinations">
        <Link to={wirePath}>The Wire</Link>
        <Link to={forgePath}>The Forge</Link>
        <Link to="/academy">Academy</Link>
        <Link to="/markets">Markets</Link>
        <Link to="/wallet">Wallet</Link>
        <Link to={SYNEXUS_PRICING_PATH}>Pantheon</Link>
        {SYN_IS_LIVE ? <Link to={`/token/${SYN_TOKEN_ID}`}>SYN</Link> : null}
      </nav>

      <section id="synscan" className="home-synscan" aria-label="SyNScan">
        {toolsReady ? (
          <ShouldIBuyPanel poolTokens={allTokens} initialScan={scanQuery} synscan />
        ) : (
          <p className="home-command-tools__loading" role="status">
            Loading SyNScan…
          </p>
        )}
      </section>

      <section className="home-pulse" aria-label="Market pulse">
        <div className="home-pulse__head">
          <p className="syn-brand-subtitle">Pulse</p>
          <Link to="/markets">Charts</Link>
        </div>
        {pulse.length ? (
          <ul className="home-pulse__list">
            {pulse.map((token) => (
              <li key={token.id}>
                <Link className="home-pulse__row" to={`/token/${encodeURIComponent(token.id)}`}>
                  <strong>{token.symbol}</strong>
                  <span>{formatPrice(token.priceUsd)}</span>
                  <span className={token.change24hPct >= 0 ? "syn-positive" : "syn-negative"}>
                    {formatPct(token.change24hPct)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="home-pulse__empty">{feedLoading ? "Syncing…" : "Pulse unavailable."}</p>
        )}
      </section>

      <p className="home-desk-trust">
        Non-custodial. <Link to="/trust">Trust</Link>
      </p>
    </div>
  );
}
