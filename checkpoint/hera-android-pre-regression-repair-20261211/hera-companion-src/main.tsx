import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { OwnerHera } from "../pages/OwnerHera";
import { refreshOwnerAccess } from "../lib/ownerAccess";
import { markNativePerformanceMode } from "../lib/nativePerformance";
import "../index.css";
import "./companion.css";

(window as Window & { __titanHeraOwner?: boolean }).__titanHeraOwner = true;
document.documentElement.classList.add("native-shell", "native-android", "hera-companion");
document.body.classList.add("native-shell");
document.title = "Hera";

void refreshOwnerAccess();
markNativePerformanceMode();

const root = document.getElementById("root");
if (root) {
  createRoot(root).render(
    <StrictMode>
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<OwnerHera />} />
        </Routes>
      </BrowserRouter>
    </StrictMode>,
  );
}
