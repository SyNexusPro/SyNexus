/**
 * Forward WalletConnect / Reown return URLs into the Capacitor WebView.
 * AppKit pairing completes over the relay; this covers cold-start returns when a
 * wallet app opens https://www.synexus.pro/... or a custom scheme back into SyNexus.
 * Never inspects or stores private keys.
 */
import { Capacitor } from "@capacitor/core";

const WALLET_RETURN_HINT =
  /(?:wc:|walletconnect|sessionTopic|requestId|relay-protocol|\/wallet|\/trade|\/get-burnt)/i;

export function shouldHandleWalletReturn(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "wc:") return true;
    if (parsed.protocol === "synexus:") return true;
    const host = parsed.hostname.replace(/^www\./, "");
    if (host !== "synexus.pro" && host !== "localhost") return false;
    return WALLET_RETURN_HINT.test(url);
  } catch {
    return WALLET_RETURN_HINT.test(url);
  }
}

function applyReturnUrl(url: string): void {
  if (!shouldHandleWalletReturn(url)) return;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      const next = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      if (next && next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
        window.location.assign(next);
      }
      return;
    }
    /* wc: / synexus: — keep the SPA on the current origin; AppKit listens via storage + relay. */
    window.dispatchEvent(new CustomEvent("synexus:walletconnect-return", { detail: { url } }));
  } catch {
    /* ignore malformed returns */
  }
}

let installed = false;

export function installReownDeepLinks(): void {
  if (installed || !Capacitor.isNativePlatform()) return;
  installed = true;
  void import("@capacitor/app").then(({ App }) => {
    void App.addListener("appUrlOpen", ({ url }) => {
      applyReturnUrl(url);
    });
    void App.getLaunchUrl().then((launch) => {
      if (launch?.url) applyReturnUrl(launch.url);
    });
  });
}
