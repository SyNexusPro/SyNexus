import { NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useTitanShell } from "../context/TitanShellContext";
import { useOpenTitanGate } from "../hooks/useOpenTitanGate";
import { useOperatorAuth } from "../hooks/useOperatorAuth";
import { useTitanLoginOpen } from "../hooks/useTitanChatOpen";
import { CONNECT_WALLET_PATH } from "../config/connectWallet";
import { isTradingEnabled } from "../config/trading";
import { HeraWakeWordControl } from "./HeraWakeWordControl";

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `bottom-nav__link${isActive ? " is-active" : ""}`;

export function BottomNav() {
  const { t } = useTranslation();
  const { closeSheet } = useTitanShell();
  const openLoginGate = useOpenTitanGate();
  const { linked, secondFactorPath } = useOperatorAuth();
  const navigate = useNavigate();
  const loginOpen = useTitanLoginOpen();
  const loginActive = loginOpen;
  const trading = isTradingEnabled();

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
          {linked ? "◉" : "⎔"}
        </span>
        {secondFactorPath ? "Verify" : linked ? t("nav.account") : t("nav.login")}
      </button>
      <NavLink to={{ pathname: "/", hash: "synscan" }} className={linkClass} onClick={closeSheet} data-tour="nav-scan">
        <span className="bottom-nav__icon" aria-hidden>
          ◎
        </span>
        SyNScan
      </NavLink>
      <NavLink to="/hub" className={linkClass} onClick={closeSheet} data-tour="nav-hub">
        <span className="bottom-nav__icon" aria-hidden>
          ⧉
        </span>
        {t("nav.hub")}
      </NavLink>
      {trading ? (
        <NavLink to="/trade" className={linkClass} onClick={closeSheet}>
          <span className="bottom-nav__icon" aria-hidden>
            ⇄
          </span>
          {t("nav.trade")}
        </NavLink>
      ) : (
        <NavLink to={CONNECT_WALLET_PATH} className={linkClass} onClick={closeSheet} data-tour="nav-wallet">
          <span className="bottom-nav__icon" aria-hidden>
            ◈
          </span>
          Wallet
        </NavLink>
      )}
      <HeraWakeWordControl />
    </nav>
  );
}
