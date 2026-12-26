import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { SynexusBootSequence } from "./components/SynexusBootSequence";
import { initSecurityBot } from "./lib/securityBot";
import { refreshOwnerAccess } from "./lib/ownerAccess";
import { restoreAlwaysOnPlayReviewSession } from "./lib/googlePlayReviewAccess";
import { installGoogleAuthReturn } from "./lib/googleAuthReturn";
import { clearExpiredProDemo, restoreActiveProTrialGrant } from "./lib/proDemo";
import { markNativePerformanceMode } from "./lib/nativePerformance";
import { realtime } from "./lib/realtime/RealtimeManager";
import { migrateLegacyStorageKeys } from "./lib/legacyStorageMigrate";
import { installReownDeepLinks } from "./lib/reown/capacitorDeepLinks";
import { pinHeraApprovedVoiceOnWindow } from "./config/heraApprovedVoice";
import { installNativeApiOrigin } from "./lib/nativeApiOrigin";
import "./i18n";
import "./index.css";
import "./styles/synFuturistic.css";

installNativeApiOrigin();
pinHeraApprovedVoiceOnWindow();
migrateLegacyStorageKeys();
initSecurityBot();
clearExpiredProDemo();
restoreActiveProTrialGrant();
void refreshOwnerAccess();
void restoreAlwaysOnPlayReviewSession();
installGoogleAuthReturn();
markNativePerformanceMode();
realtime.start();

/** Deep-link returns only — AppKit SDK loads when /wallet (or other wallet routes) mount. */
installReownDeepLinks();

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <SynexusBootSequence>
          <App />
          <Analytics />
        </SynexusBootSequence>
      </ErrorBoundary>
    </StrictMode>,
  );
}
