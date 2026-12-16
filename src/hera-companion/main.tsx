import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { OwnerHera } from "../pages/OwnerHera";
import { refreshOwnerAccess } from "../lib/ownerAccess";
import { markNativePerformanceMode } from "../lib/nativePerformance";
import { heraLiveVoice } from "../services/heraVoice";
import "../index.css";
import "./companion.css";

(window as Window & { __titanHeraOwner?: boolean; __HERA_APPROVED_VOICE__?: string; heraLiveVoice?: typeof heraLiveVoice }).__titanHeraOwner = true;
(window as Window & { __HERA_APPROVED_VOICE__?: string }).__HERA_APPROVED_VOICE__ = "marin";
(window as Window & { heraLiveVoice?: typeof heraLiveVoice }).heraLiveVoice = heraLiveVoice;
document.documentElement.classList.add("native-shell", "native-android", "hera-companion");
document.body.classList.add("native-shell");
document.title = "Hera";

try {
  localStorage.setItem("synexus_hera_voice_rev", "marin-sultry-mid-1");
  localStorage.removeItem("synexus_hera_voice");
  localStorage.setItem("synexus_hera_wake_consent", "1");
  localStorage.setItem("synexus_hera_wake_enabled", "1");
} catch {
  /* private mode */
}

void refreshOwnerAccess();
markNativePerformanceMode();

const root = document.getElementById("root");
if (root) {
  // No StrictMode on companion: remount tears WebRTC and creates dead air + wake beeps.
  createRoot(root).render(
    <BrowserRouter>
      <Routes>
        <Route path="*" element={<OwnerHera />} />
      </Routes>
    </BrowserRouter>,
  );
}
