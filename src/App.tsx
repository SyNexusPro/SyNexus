import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "./components/AppShell";
import { GoogleAnalytics } from "./components/GoogleAnalytics";
import { NativePerformanceInit } from "./components/NativePerformanceInit";
import { SiteAnalyticsListener } from "./components/SiteAnalyticsListener";
import { isNativeAndroid } from "./lib/bootExperience";
import { lazyWithRetry } from "./lib/lazyWithRetry";
import { AuthGuard } from "./security/AuthGuard";
import { MfaGuard } from "./security/MfaGuard";
import { COMMUNITY_PATH } from "./config/community";

/** Android: static home only — never load Matrix / ShouldIBuy / market feed chunk. */
const HomeFeed = lazyWithRetry(
  () =>
    isNativeAndroid()
      ? import("./pages/AndroidHomeStatic").then((m) => ({ default: m.AndroidHomeStatic }))
      : import("./pages/HomeFeed").then((m) => ({ default: m.HomeFeed })),
  "Home",
);
const EcosystemHub = lazyWithRetry(
  () => import("./pages/EcosystemHub").then((m) => ({ default: m.EcosystemHub })),
  "Hub",
);
const HeraAcademy = lazyWithRetry(
  () => import("./pages/HeraAcademy").then((m) => ({ default: m.HeraAcademy })),
  "CrYpt Academy",
);
const Pulse = lazyWithRetry(
  () => import("./pages/Pulse").then((m) => ({ default: m.Pulse })),
  "Pulse",
);
const Terms = lazy(() =>
  import("./pages/Terms").then((m) => ({ default: m.Terms })),
);
const Privacy = lazy(() =>
  import("./pages/Privacy").then((m) => ({ default: m.Privacy })),
);
const AccountDeletion = lazy(() =>
  import("./pages/AccountDeletion").then((m) => ({ default: m.AccountDeletion })),
);
const DataDeletion = lazy(() =>
  import("./pages/DataDeletion").then((m) => ({ default: m.DataDeletion })),
);
const LiquidityTreasury = lazy(() =>
  import("./pages/LiquidityTreasury").then((m) => ({ default: m.LiquidityTreasury })),
);
const TokenDetail = lazy(() =>
  import("./pages/TokenDetail").then((m) => ({ default: m.TokenDetail })),
);
const GetBurnt = lazy(() =>
  import("./pages/GetBurnt").then((m) => ({ default: m.GetBurnt })),
);
const MarketingCommand = lazy(() =>
  import("./pages/MarketingCommand").then((m) => ({ default: m.MarketingCommand })),
);
const About = lazy(() => import("./pages/About").then((m) => ({ default: m.About })));
const Trust = lazy(() => import("./pages/Trust").then((m) => ({ default: m.Trust })));
const Contact = lazy(() => import("./pages/Contact").then((m) => ({ default: m.Contact })));
const Disclaimer = lazy(() => import("./pages/Disclaimer").then((m) => ({ default: m.Disclaimer })));
const Faq = lazy(() => import("./pages/Faq").then((m) => ({ default: m.Faq })));
const BlogIndex = lazy(() => import("./pages/Blog").then((m) => ({ default: m.BlogIndex })));
const BlogPostView = lazy(() => import("./pages/Blog").then((m) => ({ default: m.BlogPostView })));
const Markets = lazy(() => import("./pages/Markets").then((m) => ({ default: m.Markets })));
const NewsIntelligence = lazy(() =>
  import("./pages/NewsIntelligence").then((m) => ({ default: m.NewsIntelligence })),
);
const Automations = lazy(() =>
  import("./pages/Automations").then((m) => ({ default: m.Automations })),
);
const AlexisTradingCenter = lazy(() =>
  import("./pages/AlexisTradingCenter").then((m) => ({ default: m.AlexisTradingCenter })),
);
const TitanTradingGateway = lazy(() =>
  import("./pages/TitanTradingGateway").then((m) => ({ default: m.TitanTradingGateway })),
);
const AlexisSetup = lazy(() =>
  import("./pages/AlexisSetup").then((m) => ({ default: m.AlexisSetup })),
);
const Watchlist = lazy(() => import("./pages/Watchlist").then((m) => ({ default: m.Watchlist })));
const SiteAnalytics = lazy(() =>
  import("./pages/SiteAnalytics").then((m) => ({ default: m.SiteAnalytics })),
);
const GodMode = lazy(() => import("./pages/GodMode").then((m) => ({ default: m.GodMode })));
const HeraDeveloper = lazy(() => import("./pages/HeraDeveloper").then((m) => ({ default: m.HeraDeveloper })));
const OwnerHera = lazy(() => import("./pages/OwnerHera").then((m) => ({ default: m.OwnerHera })));
const OwnerOlympus = lazy(() => import("./pages/OwnerOlympus").then((m) => ({ default: m.OwnerOlympus })));
const OwnerIntegrations = lazy(() => import("./pages/OwnerIntegrations").then((m) => ({ default: m.OwnerIntegrations })));
const OwnerIntelligence = lazy(() => import("./pages/OwnerIntelligence").then((m) => ({ default: m.OwnerIntelligence })));
const ResetPassword = lazy(() =>
  import("./pages/ResetPassword").then((m) => ({ default: m.ResetPassword })),
);
const Pricing = lazyWithRetry(
  () => import("./pages/Pricing").then((m) => ({ default: m.Pricing })),
  "Pricing",
);
const Welcome = lazy(() => import("./pages/Welcome").then((m) => ({ default: m.Welcome })));
const RefundPolicy = lazy(() =>
  import("./pages/RefundPolicy").then((m) => ({ default: m.RefundPolicy })),
);
const ConnectWallet = lazy(() =>
  import("./pages/ConnectWallet").then((m) => ({ default: m.ConnectWallet })),
);
const SynWalletDevGate = lazy(() =>
  import("./pages/SynWalletDevGate").then((m) => ({ default: m.SynWalletDevGate })),
);
const HeraFacePreview = import.meta.env.DEV
  ? lazy(() => import("./pages/HeraFacePreview").then((m) => ({ default: m.HeraFacePreview })))
  : null;
const WalletComingSoon = lazy(() =>
  import("./pages/WalletComingSoon").then((m) => ({ default: m.WalletComingSoon })),
);
const InviteEarn = lazy(() => import("./pages/InviteEarn").then((m) => ({ default: m.InviteEarn })));
const Trade = lazyWithRetry(() => import("./pages/Trade").then((m) => ({ default: m.Trade })), "Trade");
const AffiliateReferralRedirect = lazy(() =>
  import("./pages/AffiliateReferralRedirect").then((m) => ({ default: m.AffiliateReferralRedirect })),
);
const MfaSetup = lazy(() => import("./pages/security/MfaSetup").then((m) => ({ default: m.MfaSetup })));
const MfaVerify = lazy(() => import("./pages/security/MfaVerify").then((m) => ({ default: m.MfaVerify })));
const SecuritySettings = lazy(() =>
  import("./pages/security/SecuritySettings").then((m) => ({ default: m.SecuritySettings })),
);
const CommunityPage = lazy(() =>
  import("./community/CommunityPage").then((m) => ({ default: m.CommunityPage })),
);

function RouteFallback() {
  return (
    <div className="detail-loading" role="status" aria-live="polite">
      <p className="detail-loading__pulse">Loading…</p>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <NativePerformanceInit />
      <GoogleAnalytics />
      <SiteAnalyticsListener />
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<HomeFeed />} />
            <Route path="ref/:handle" element={<AffiliateReferralRedirect />} />
            <Route path="hub" element={<EcosystemHub />} />
            <Route
              path={COMMUNITY_PATH.slice(1)}
              element={
                <AuthGuard>
                  <CommunityPage />
                </AuthGuard>
              }
            />
            <Route path="about" element={<About />} />
            <Route path="trust" element={<Trust />} />
            <Route path="contact" element={<Contact />} />
            <Route path="faq" element={<Faq />} />
            <Route path="disclaimer" element={<Disclaimer />} />
            <Route
              path="pulse"
              element={
                <MfaGuard>
                  <Pulse />
                </MfaGuard>
              }
            />
            <Route
              path="security"
              element={
                <AuthGuard requireAal2>
                  <SecuritySettings />
                </AuthGuard>
              }
            />
            <Route
              path="security/setup"
              element={
                <AuthGuard>
                  <MfaSetup />
                </AuthGuard>
              }
            />
            <Route
              path="security/verify"
              element={
                <AuthGuard>
                  <MfaVerify />
                </AuthGuard>
              }
            />
            <Route path="god" element={<GodMode />} />
            <Route path="hera-developer" element={<HeraDeveloper />} />
            <Route path="owner/hera" element={<OwnerHera />} />
            <Route path="owner/hera/command" element={<OwnerHera />} />
            <Route path="owner/olympus" element={<OwnerOlympus />} />
            <Route path="owner/integrations" element={<OwnerIntegrations />} />
            <Route path="owner/intelligence" element={<OwnerIntelligence />} />
            <Route path="reset-password" element={<ResetPassword />} />
            <Route path="invite" element={<InviteEarn />} />
            <Route path="invite/:code" element={<InviteEarn />} />
            <Route path="pricing" element={<Pricing />} />
            <Route path="academy" element={<HeraAcademy />} />
            <Route path="welcome" element={<Welcome />} />
            <Route path="refund-policy" element={<RefundPolicy />} />
            <Route path="terms" element={<Terms />} />
            <Route path="privacy" element={<Privacy />} />
            <Route path="account-deletion" element={<AccountDeletion />} />
            <Route path="delete-account" element={<Navigate to="/account-deletion" replace />} />
            <Route path="data-deletion" element={<DataDeletion />} />
            <Route path="request-data-deletion" element={<Navigate to="/data-deletion" replace />} />
            <Route path="wallet-terms" element={<WalletComingSoon />} />
            <Route path="wallet" element={<ConnectWallet />} />
            <Route path="dev/syn-wallet/*" element={<SynWalletDevGate />} />
            <Route path="liquidity-treasury" element={<LiquidityTreasury />} />
            <Route path="marketing-command" element={<MarketingCommand />} />
            <Route path="analytics" element={<SiteAnalytics />} />
            <Route path="blog" element={<BlogIndex />} />
            <Route path="blog/:slug" element={<BlogPostView />} />
            <Route path="markets" element={<Markets />} />
            <Route path="news" element={<NewsIntelligence />} />
            <Route path="business" element={<Navigate to="/hub" replace />} />
            <Route path="automations" element={<Automations />} />
            <Route path="alexis" element={<AlexisTradingCenter />} />
            <Route path="alexis/setup" element={<AlexisSetup />} />
            <Route path="trading-gateway" element={<TitanTradingGateway />} />
            <Route path="learn" element={<Navigate to="/blog" replace />} />
            <Route
              path="watchlist"
              element={
                <AuthGuard requireAal2>
                  <Watchlist />
                </AuthGuard>
              }
            />
            <Route path="token/:tokenId" element={<TokenDetail />} />
            <Route path="get-burnt" element={<GetBurnt />} />
            <Route path="trade" element={<Trade />} />
          </Route>
          {HeraFacePreview ? <Route path="dev/hera-face" element={<HeraFacePreview />} /> : null}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
