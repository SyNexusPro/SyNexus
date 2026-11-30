import { useMemo, useState, useEffect, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { TokenCard } from "../components/TokenCard";
import { NonCustodialDisclaimer } from "../components/NonCustodialDisclaimer";
import { SynexusLiveScanner } from "../components/SynexusLiveScanner";
import { ShouldIBuyPanel } from "../components/ShouldIBuyPanel";
import { TopMoversPanel } from "../components/TopMoversPanel";
import { SynCoinLaunchBanner } from "../components/SynCoinLaunchBanner";
import { BeginnerQuickStart } from "../components/BeginnerQuickStart";
import { SentinelAlertsHub } from "../components/SentinelAlertsHub";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import { enableHeraWakeWordFromUi } from "../lib/hera/wakeWord";
import { useAppIsActive } from "../hooks/useAppIsActive";
import { useOracleMarketFeed } from "../lib/useOracleMarketFeed";
import { isNativeAndroid } from "../lib/bootExperience";
import { sampleTokens, type Token } from "../data/tokens";
import { searchTradeTokens } from "../services/marketDataService";
import { EnterSynexusButton } from "../community/EnterSynexusButton";
import { useHeraWakeWordSetting } from "../hooks/useHeraWakeWordSetting";
import { openTitanChat } from "../lib/openOracleLogin";
import { COMMUNITY_PATH, isCommunityEnabled } from "../config/community";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { formatPrice } from "../community/utils/format";

function formatPct(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

type FeatureCard = {
  id: string;
  title: string;
  body: string;
  icon: ReactNode;
  to?: string;
  onClick?: () => void;
};

function FeatureIcon({ children }: { children: ReactNode }) {
  return (
    <span className="home-feature-card__icon" aria-hidden>
      {children}
    </span>
  );
}

export function HomeFeed() {
  const { isSimple } = useSynexusUIMode();
  const appActive = useAppIsActive();
  const nativeAndroid = isNativeAndroid();
  const { enabled: listenEnabled } = useHeraWakeWordSetting();
  const [searchParams] = useSearchParams();
  const scanQuery = searchParams.get("scan")?.trim() ?? "";
  /** Defer heavy home panels on Android so first paint / nav stay responsive. */
  const [toolsReady, setToolsReady] = useState(!nativeAndroid);

  useEffect(() => {
    if (!nativeAndroid) return;
    let cancelled = false;
    const arm = () => {
      if (!cancelled) setToolsReady(true);
    };
    // Prefer idle; fall back so tools still appear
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

  const { tokens: feedTokens, feedSource, loading: feedLoading } = useOracleMarketFeed({
    enabled: appActive && toolsReady,
    intervalMs: nativeAndroid ? 120_000 : 90_000,
  });
  const allTokens = feedTokens.length ? feedTokens : sampleTokens;
  const trendingTokens = useMemo(
    () =>
      allTokens
        .slice()
        .sort((a, b) => b.change24hPct - a.change24hPct)
        .slice(0, 3),
    [allTokens],
  );
  const guardianAlerts = useMemo(
    () => (nativeAndroid ? [] : allTokens.filter((token) => token.guardianRisk !== "SAFE")),
    [allTokens, nativeAndroid],
  );
  const saferTokens = useMemo(
    () => (nativeAndroid ? [] : allTokens.filter((token) => token.guardianRisk === "SAFE")),
    [allTokens, nativeAndroid],
  );
  const dexLiveCount = feedSource === "live" ? allTokens.length : 0;
  const [feedError, setFeedError] = useState<string | null>(null);
  const [coinSearch, setCoinSearch] = useState("");
  const [searchedTokens, setSearchedTokens] = useState<Token[]>([]);
  const [searchingTokens, setSearchingTokens] = useState(false);

  useEffect(() => {
    if (!toolsReady) return;
    if (!feedLoading && !feedTokens.length) {
      setFeedError("Market data is not available right now. Showing sample tokens.");
    } else {
      setFeedError(null);
    }
  }, [feedLoading, feedTokens.length, toolsReady]);

  useEffect(() => {
    const query = coinSearch.trim();
    if (query.length < 2) {
      setSearchedTokens([]);
      setSearchingTokens(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearchingTokens(true);
      void searchTradeTokens(query, allTokens)
        .then((hits) => {
          if (!cancelled) setSearchedTokens(hits);
        })
        .catch(() => {
          if (!cancelled) setSearchedTokens([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingTokens(false);
        });
    }, 320);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [allTokens, coinSearch]);

  const featureCards: FeatureCard[] = [
    {
      id: "markets",
      title: "Markets",
      body: "Crypto, Stocks, Forex & Market Intelligence.",
      to: "/markets",
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M4 19V5M4 19h16" />
            <path d="M8 16V10M12 16V7M16 16v-4" />
          </svg>
        </FeatureIcon>
      ),
    },
    {
      id: "ai",
      title: "AI Assistant",
      body: "Say “Hera” to talk to her.",
      onClick: enableHeraWakeWordFromUi,
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <rect x="5" y="8" width="14" height="10" rx="3" />
            <circle cx="9.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
            <circle cx="14.5" cy="13" r="1.1" fill="currentColor" stroke="none" />
            <path d="M12 4v2M9 18v2M15 18v2" />
          </svg>
        </FeatureIcon>
      ),
    },
    {
      id: "cyber",
      title: "Cybersecurity",
      body: "Threat detection, scans & protection.",
      to: "/trust",
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-3z" />
            <circle cx="12" cy="12" r="2.2" />
          </svg>
        </FeatureIcon>
      ),
    },
    {
      id: "news",
      title: "News Intelligence",
      body: "Real-time news, insights & event impact.",
      to: "/news",
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="8" />
            <path d="M4 12h16M12 4c2.5 2.5 3.5 5.5 3.5 8S14.5 17.5 12 20M12 4c-2.5 2.5-3.5 5.5-3.5 8S9.5 17.5 12 20" />
          </svg>
        </FeatureIcon>
      ),
    },
    {
      id: "automations",
      title: "Automations",
      body: "Build AI workflows that work for you.",
      to: "/automations",
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="3" />
            <path d="M12 3v2.5M12 18.5V21M4.9 6.1l1.8 1.8M17.3 16.1l1.8 1.8M3 12h2.5M18.5 12H21M4.9 17.9l1.8-1.8M17.3 7.9l1.8-1.8" />
          </svg>
        </FeatureIcon>
      ),
    },
    {
      id: "learning",
      title: "Journal",
      body: "Guides for Solana research and scam defense.",
      to: "/blog",
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M3 9l9-4 9 4-9 4-9-4z" />
            <path d="M7 11.5v4.2c0 .6 2.2 2.3 5 2.3s5-1.7 5-2.3v-4.2" />
            <path d="M21 9v6" />
          </svg>
        </FeatureIcon>
      ),
    },
    {
      id: "watchlist",
      title: "Watchlist",
      body: "Track what matters most to you.",
      to: "/watchlist",
      icon: (
        <FeatureIcon>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M12 3.5l2.4 4.9 5.4.8-3.9 3.8.9 5.4L12 15.8l-4.8 2.6.9-5.4-3.9-3.8 5.4-.8L12 3.5z" />
          </svg>
        </FeatureIcon>
      ),
    },
  ];

  const highlightMovers = trendingTokens.slice(0, 3);
  const communityOn = isCommunityEnabled();

  return (
    <div className={`page page--command syn-command-center${isSimple ? " page--easy" : ""}`}>
      <header className="syn-topbar" data-tour="welcome-brand">
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <img className="syn-topbar__mark" src="/synexus-brand-mark.png" alt="SyNexus" draggable={false} />
          <div>
            <p className="syn-brand-title" style={{ margin: 0, fontSize: "1.05rem" }}>
              SyNexus
            </p>
            <p className="syn-brand-subtitle" style={{ margin: 0 }}>
              Powered by Titan AI
            </p>
          </div>
        </div>
        {listenEnabled && !nativeAndroid ? <EnterSynexusButton /> : null}
      </header>

      <section className="syn-dashboard-grid" aria-label="Command center">
        <aside className="syn-panel" aria-label="Hera briefing">
          <p className="syn-brand-subtitle" style={{ margin: "0 0 8px" }}>
            Hera
          </p>
          <h2 className="syn-brand-title" style={{ margin: "0 0 10px", fontSize: "1.15rem", letterSpacing: "0.04em" }}>
            Your AI strategist, analyst, and command center
          </h2>
          <p style={{ margin: 0, color: "var(--syn-muted)", lineHeight: 1.45, fontSize: "0.92rem" }}>
            {isSimple
              ? "Paste a coin. Get a clear yes, wait, or don’t. Talk to Hera anytime."
              : "Markets. Business. Security. Automation. All connected — ask in plain English."}
          </p>
          <p style={{ margin: "14px 0 0", color: "var(--syn-neon)", fontSize: "0.78rem", letterSpacing: "0.08em" }}>
            ● ONLINE
          </p>
          <button type="button" className="syn-button" style={{ marginTop: 14 }} onClick={() => openTitanChat()}>
            Talk to Hera
          </button>
        </aside>

        <div className="syn-panel" style={{ display: "grid", placeItems: "center", textAlign: "center", gap: 12 }}>
          <p className="syn-brand-subtitle" style={{ margin: 0 }}>
            Command
          </p>
          <p className="syn-brand-title" style={{ margin: 0, fontSize: "1.05rem" }}>
            Open Hera
          </p>
          <p style={{ margin: 0, color: "var(--syn-muted)", fontSize: "0.88rem", maxWidth: 280 }}>
            Talk, scan, and run your desk — Hera opens in her full experience, unchanged.
          </p>
          <button type="button" className="syn-button" onClick={() => openTitanChat()}>
            Enter Hera
          </button>
        </div>

        <aside className="syn-panel" aria-label="Live markets">
          <p className="syn-brand-subtitle" style={{ margin: "0 0 12px" }}>
            Live markets
          </p>
          {highlightMovers.length ? (
            <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
              {highlightMovers.map((token) => (
                <li
                  key={token.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    alignItems: "baseline",
                    padding: "10px 12px",
                    borderRadius: 10,
                    border: "1px solid var(--syn-border)",
                    background: "rgba(2, 5, 14, 0.65)",
                  }}
                >
                  <strong>{token.symbol}</strong>
                  <span>{formatPrice(token.priceUsd)}</span>
                  <span className={token.change24hPct >= 0 ? "syn-positive" : "syn-negative"}>
                    {formatPct(token.change24hPct)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ margin: 0, color: "var(--syn-muted)" }}>
              {feedLoading ? "Loading live movers…" : "Live movers unavailable right now."}
            </p>
          )}
        </aside>
      </section>

      <section className="syn-feature-grid" aria-label="SyNexus surfaces" style={{ margin: "18px 0" }}>
        <Link className="syn-feature-card" to={communityOn ? COMMUNITY_PATH : "/hub"}>
          <strong>The Wire</strong>
          <span style={{ color: "var(--syn-muted)" }}>The social pulse of SyNexus</span>
        </Link>
        <Link
          className="syn-feature-card"
          to={communityOn ? `${COMMUNITY_PATH}?section=forge` : "/hub"}
        >
          <strong>The Forge</strong>
          <span style={{ color: "var(--syn-muted)" }}>Build · Create · Deploy</span>
        </Link>
        <Link className="syn-feature-card syn-feature-card--pantheon" to={SYNEXUS_PRICING_PATH}>
          <strong>
            <span aria-hidden style={{ marginRight: 8 }}>♔</span>
            Pantheon
          </strong>
          <span style={{ color: "#d29aff" }}>Elite access · Advanced AI</span>
        </Link>
      </section>

      {isSimple ? null : (
        <section className="home-feature-grid" role="list" aria-label="More tools">
          {featureCards.map((card) => {
            const inner = (
              <>
                {card.icon}
                <span className="home-feature-card__title">{card.title}</span>
                <span className="home-feature-card__body">{card.body}</span>
              </>
            );

            if (card.onClick) {
              return (
                <button
                  key={card.id}
                  type="button"
                  className="home-feature-card"
                  role="listitem"
                  data-tour={card.id === "ai" ? "home-feature-hera" : undefined}
                  onClick={card.onClick}
                >
                  {inner}
                </button>
              );
            }

            return (
              <Link key={card.id} className="home-feature-card" role="listitem" to={card.to ?? "/"}>
                {inner}
              </Link>
            );
          })}
        </section>
      )}

      <div className="home-command-tools">
        {!toolsReady ? (
          <p className="home-command-tools__loading" role="status">
            Loading tools…
          </p>
        ) : (
          <>
        <SynCoinLaunchBanner />
        <BeginnerQuickStart />

        <section id="scan" className="home-command-tools__scan">
          <ShouldIBuyPanel poolTokens={allTokens} initialScan={scanQuery} />
          {nativeAndroid ? null : <TopMoversPanel />}
        </section>

        {isSimple ? (
          <>
            <section className="simple-launch-links">
              <Link to="/pulse#wallet-performance" className="simple-launch-links__card">
                <p className="simple-launch-links__eyebrow">Track</p>
                <h2>Wallet dashboard</h2>
                <p>See wins, losses, and habits — your trading stats in one place.</p>
              </Link>
              <button type="button" className="simple-launch-links__card" onClick={enableHeraWakeWordFromUi}>
                <p className="simple-launch-links__eyebrow">Ask</p>
                <h2>Say Hera</h2>
                <p>Turn on Listen, then say “Hera” — ask her about any coin in plain English.</p>
              </button>
            </section>

            <section className="token-section">
              <div className="token-section__head">
                <h2 className="token-section__title">Popular right now</h2>
                <p className="token-section__lede">Tap any coin to scan it first</p>
              </div>
              <ul className="token-list">
                {trendingTokens.map((token) => (
                  <li key={`trend-${token.id}`}>
                    <TokenCard token={token} />
                  </li>
                ))}
              </ul>
            </section>
          </>
        ) : (
          <>
            {nativeAndroid ? null : <SentinelAlertsHub tokens={allTokens} />}

            {nativeAndroid ? null : (
              <SynexusLiveScanner
                tokens={allTokens}
                feedSource={feedSource}
                dexLiveCount={dexLiveCount}
                loading={feedLoading}
                error={feedError}
              />
            )}

            <section className="coin-search-panel">
              <h2 className="token-section__title coin-search-panel__title">Token search</h2>
              <input
                id="token-search"
                className="coin-search-panel__input"
                value={coinSearch}
                onChange={(event) => setCoinSearch(event.target.value)}
                placeholder="Name, symbol, or mint"
                aria-label="Search tokens"
              />
              {coinSearch.trim() ? (
                searchingTokens ? (
                  <p className="coin-search-panel__empty">Searching tokens…</p>
                ) : searchedTokens.length ? (
                  <ul className="token-list coin-search-panel__results">
                    {searchedTokens.slice(0, nativeAndroid ? 8 : 40).map((token) => (
                      <li key={`search-${token.mintAddress ?? token.id}`}>
                        <TokenCard token={token} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="coin-search-panel__empty">
                    No matching mints from the sources that responded. Paste a mint address if the symbol is shared.
                  </p>
                )
              ) : null}
            </section>

            <section className="token-section">
              <div className="token-section__head">
                <h2 className="token-section__title">Trending Tokens</h2>
                <p className="token-section__lede">Fast movers across the SyNexus feed</p>
              </div>
              <ul className="token-list">
                {trendingTokens.map((token) => (
                  <li key={`trend-${token.id}`}>
                    <TokenCard token={token} />
                  </li>
                ))}
              </ul>
            </section>

            {nativeAndroid ? null : (
              <>
                <section className="token-section">
                  <div className="token-section__head">
                    <h2 className="token-section__title">SyNexus risk alerts</h2>
                    <p className="token-section__lede">Warning and danger bands that need attention</p>
                  </div>
                  <ul className="token-list">
                    {guardianAlerts.map((token) => (
                      <li key={`alert-${token.id}`}>
                        <TokenCard token={token} />
                      </li>
                    ))}
                  </ul>
                </section>

                <section className="token-section">
                  <div className="token-section__head">
                    <h2 className="token-section__title">Verified / Safer Tokens</h2>
                    <p className="token-section__lede">Tokens currently classified in the SyNexus Safe band</p>
                  </div>
                  <ul className="token-list">
                    {saferTokens.map((token) => (
                      <li key={`safe-${token.id}`}>
                        <TokenCard token={token} />
                      </li>
                    ))}
                  </ul>
                </section>
              </>
            )}
          </>
        )}

        {isSimple ? (
          <p className="easy-trust-note">
            Non-custodial — SyNexus never holds your keys.{" "}
            <Link to="/trust">How we keep you safe →</Link>
          </p>
        ) : (
          <NonCustodialDisclaimer className="home-non-custodial" />
        )}
          </>
        )}
      </div>
    </div>
  );
}
