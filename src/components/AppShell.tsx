import { Link, Outlet, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ConnectedWalletProvider } from "../context/ConnectedWalletContext";
import { TitanShellProvider } from "../context/TitanShellContext";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import { useTitanChatOpen } from "../hooks/useTitanChatOpen";
import { RouteErrorBoundary } from "./RouteErrorBoundary";
import { BottomNav } from "./BottomNav";
import { UIModeToggle } from "./UIModeToggle";
import { TitanSheet } from "./TitanSheet";
import { HeraWakeWordHost } from "./HeraWakeWordHost";
import { ProDemoBanner } from "./ProDemoBanner";
import { BeginnerModeCoach } from "./BeginnerModeCoach";
import { WhaleAlertToaster } from "./WhaleAlertToaster";
import { TitanLiveAlerts } from "./TitanLiveAlerts";
import { HeraWalkthrough } from "./HeraWalkthrough";
import { HeraAwakening } from "./hera/awakening/HeraAwakening";
import { HeraOnboardingBoundary } from "./HeraOnboardingBoundary";
import { OnboardingTour } from "./OnboardingTour";
import { SynCommandNav } from "./SynCommandNav";
import { SYNEXUS_VAULT_PATH, SYNEXUS_VAULT_PRODUCT_NAME } from "../config/walletComingSoon";
import { isTradingEnabled } from "../config/trading";
import { SecondFactorRedirect } from "../security/SecondFactorRedirect";
import { OwnerConversationSync } from "./OwnerConversationSync";
import { isOwnerScreen } from "../lib/ownerScreen";
import { TitanAiBrandSignature } from "./TitanAiBrandSignature";

export function AppShell() {
  return (
    <TitanShellProvider>
      <ConnectedWalletProvider>
        <AppShellFrame />
      </ConnectedWalletProvider>
    </TitanShellProvider>
  );
}

function AppShellFrame() {
  const { t } = useTranslation();
  const { isSimple } = useSynexusUIMode();
  const pathname = useLocation().pathname;
  const isHome = pathname === "/";
  const isPricing = pathname === "/pricing";
  const heraOpen = useTitanChatOpen();
  const trading = isTradingEnabled();
  const ownerScreen = isOwnerScreen();

  return (
    <div
      className={`app-shell syn-command-shell${isSimple ? " app-shell--easy" : " app-shell--advanced"}${isHome ? " app-shell--home" : ""}${isPricing ? " app-shell--pricing" : ""}${heraOpen ? " app-shell--hera" : ""}`}
    >
      <SecondFactorRedirect />
      <OwnerConversationSync />
      {ownerScreen ? null : <SynCommandNav />}
      <div className="app-shell__dashboard">
        {!isHome && !isPricing && !ownerScreen ? <ProDemoBanner /> : null}
        {ownerScreen ? null : <WhaleAlertToaster />}
        {ownerScreen ? null : <TitanLiveAlerts />}
        <main className="app-main">
          {!isHome && !isPricing && !ownerScreen ? (
            <>
              <div className="app-mode-bar">
                <UIModeToggle />
              </div>
              <BeginnerModeCoach />
            </>
          ) : null}
          <RouteErrorBoundary label="page">
            <Outlet />
          </RouteErrorBoundary>
        </main>
        {isHome || isPricing || ownerScreen ? null : (
          <footer className="app-footer">
            <div className="app-footer__brand">
              <TitanAiBrandSignature size="footer" title="Titan AI — Intelligence Beyond Limits" />
            </div>
            <Link className="app-footer__link" to="/about">
              {t("footer.about")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/trust">
              {t("footer.trust")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/contact">
              {t("footer.contact")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/hub">
              {t("footer.hub")}
            </Link>
            {trading ? (
              <>
                <span className="app-footer__sep" aria-hidden>
                  ·
                </span>
                <Link className="app-footer__link" to="/trade">
                  {t("footer.trade")}
                </Link>
              </>
            ) : null}
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/faq">
              {t("footer.faq")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/pricing">
              {t("footer.pricing")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/terms">
              {t("footer.terms")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/privacy">
              {t("footer.privacy")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/refund-policy">
              {t("footer.refunds")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/invite">
              Invite and Earn
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/blog">
              {t("footer.blog")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/disclaimer">
              {t("footer.disclaimer")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/data-deletion">
              {t("footer.deleteData")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to="/account-deletion">
              {t("footer.deleteAccount")}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link className="app-footer__link" to={SYNEXUS_VAULT_PATH} title={SYNEXUS_VAULT_PRODUCT_NAME}>
              {SYNEXUS_VAULT_PRODUCT_NAME}
            </Link>
            <span className="app-footer__sep" aria-hidden>
              ·
            </span>
            <Link
              className="app-footer__link"
              to="/liquidity-treasury"
              title="SyNexus Coin Liquidity Treasury"
            >
              Liquidity Treasury
            </Link>
          </footer>
        )}
      </div>
      {ownerScreen ? null : (
        <>
          <TitanSheet />
          <HeraWakeWordHost />
          {isPricing ? null : <BottomNav />}
          <HeraOnboardingBoundary>
            <HeraWalkthrough />
            <HeraAwakening />
            <OnboardingTour />
          </HeraOnboardingBoundary>
        </>
      )}
    </div>
  );
}
