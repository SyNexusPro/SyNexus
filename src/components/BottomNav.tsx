import { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTitanShell } from "../context/TitanShellContext";
import { useOpenTitanGate } from "../hooks/useOpenTitanGate";
import { useOperatorAuth } from "../hooks/useOperatorAuth";
import { useTitanLoginOpen } from "../hooks/useTitanChatOpen";
import { CONNECT_WALLET_PATH } from "../config/connectWallet";
import { isTradingEnabled } from "../config/trading";
import { supabase } from "../lib/supabaseClient";
import { HeraWakeWordControl } from "./HeraWakeWordControl";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `bottom-nav__link${isActive ? " is-active" : ""}`;

export function BottomNav() {
  const { t } = useTranslation();
  const { closeSheet } = useTitanShell();
  const openLoginGate = useOpenTitanGate();
  const { linked, secondFactorPath, userId } = useOperatorAuth();
  const navigate = useNavigate();
  const loginOpen = useTitanLoginOpen();
  const loginActive = loginOpen;
  const trading = isTradingEnabled();
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled) setHasSession(Boolean(data.session?.user));
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setHasSession(Boolean(session?.user));
    });
    return () => {
      cancelled = true;
      data.subscription.unsubscribe();
    };
  }, []);

  const signedIn = linked || Boolean(userId) || hasSession;
  const accountLabel = secondFactorPath ? "Verify" : signedIn ? t("nav.account") : t("nav.login");

  return (
    <nav className={`bottom-nav${trading ? " bottom-nav--trade" : ""}`} aria-label={t("nav.primary")}>
      <button
        type="button"
        className={`bottom-nav__link${loginActive ? " is-active" : ""}`}
        data-tour="nav-login"
        onClick={() => {
          if (secondFactorPath) {
            closeSheet();
            navigate(secondFactorPath);
            return;
          }
          openLoginGate();
        }}
        aria-current={loginActive ? "page" : undefined}
      >
        <span className="bottom-nav__icon bottom-nav__icon--login" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="12" cy="8" r="3.2" />
            <path d="M5.5 19c1.2-3.2 3.5-4.6 6.5-4.6S17.8 15.8 19 19" />
          </svg>
        </span>
        {accountLabel}
      </button>
      <NavLink to={{ pathname: "/", hash: "synscan" }} className={linkClass} onClick={closeSheet} data-tour="nav-scan">
        <span className="bottom-nav__icon" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="11" cy="11" r="6.2" />
            <path d="M16 16.5 20 21" />
          </svg>
        </span>
        SynScan
      </NavLink>
      <NavLink to="/hub" className={linkClass} onClick={closeSheet} data-tour="nav-hub">
        <span className="bottom-nav__icon" aria-hidden>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="4" y="4" width="7" height="7" />
            <rect x="13" y="4" width="7" height="7" />
            <rect x="4" y="13" width="7" height="7" />
            <rect x="13" y="13" width="7" height="7" />
          </svg>
        </span>
        {t("nav.hub")}
      </NavLink>
      {trading ? (
        <NavLink to="/trade" className={linkClass} onClick={closeSheet}>
          <span className="bottom-nav__icon" aria-hidden>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 16h7V7" />
              <path d="M20 8h-7v9" />
              <path d="M8 12H4l3-3M16 12h4l-3 3" />
            </svg>
          </span>
          {t("nav.trade")}
        </NavLink>
      ) : (
        <NavLink to={CONNECT_WALLET_PATH} className={linkClass} onClick={closeSheet} data-tour="nav-wallet">
          <span className="bottom-nav__icon" aria-hidden>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
              <rect x="3.5" y="6.5" width="17" height="12" rx="1.5" />
              <path d="M3.5 10h17" />
              <circle cx="16.5" cy="14.2" r="1.1" fill="currentColor" stroke="none" />
            </svg>
          </span>
          Wallet
        </NavLink>
      )}
      <HeraWakeWordControl />
    </nav>
  );
}
