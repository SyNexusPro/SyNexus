import { Capacitor } from "@capacitor/core";
import { PUBLIC_SITE_URL } from "../config/site";

const PRODUCTION_ORIGIN = PUBLIC_SITE_URL.replace(/\/$/, "");

function isBundledNativeOrigin(origin: string): boolean {
  // Live-reload shells still use the Vite origin, which already serves /api/*.
  if (/:5173$/i.test(origin) || /:(5173)\b/.test(origin)) return false;
  return /^(capacitor|ionic):/i.test(origin) || /^https?:\/\/(localhost|127\.0\.0\.1)$/i.test(origin);
}

/** Production API origin when the native shell is serving bundled assets. */
export function nativeApiOrigin(): string | null {
  if (typeof window === "undefined") return null;
  if (!Capacitor.isNativePlatform()) return null;
  const origin = window.location.origin;
  if (/^https:\/\/(www\.)?synexus\.pro$/i.test(origin)) return null;
  if (isBundledNativeOrigin(origin)) return PRODUCTION_ORIGIN;
  return null;
}

export function resolveNativeApiUrl(input: string): string {
  const base = nativeApiOrigin();
  if (!base) return input;
  if (input.startsWith("/api/")) return `${base}${input}`;
  try {
    const url = new URL(input, window.location.href);
    if (url.origin === window.location.origin && url.pathname.startsWith("/api/")) {
      return `${base}${url.pathname}${url.search}${url.hash}`;
    }
  } catch {
    /* keep the original request */
  }
  return input;
}

export function resolveNativeRealtimeWsUrl(): string | null {
  const base = nativeApiOrigin();
  if (!base) return null;
  return `${base.replace(/^http/i, "ws")}/api/realtime/ws`;
}

let installed = false;

/** Point relative `/api/*` calls at production when the iOS/Android shell loads `dist/`. */
export function installNativeApiOrigin(): void {
  if (installed || typeof window === "undefined") return;
  if (!nativeApiOrigin()) return;
  installed = true;

  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === "string") {
      return originalFetch(resolveNativeApiUrl(input), init);
    }
    if (input instanceof URL) {
      return originalFetch(resolveNativeApiUrl(input.toString()), init);
    }
    if (typeof Request !== "undefined" && input instanceof Request) {
      const next = resolveNativeApiUrl(input.url);
      if (next !== input.url) {
        return originalFetch(new Request(next, input), init);
      }
    }
    return originalFetch(input, init);
  }) as typeof window.fetch;
}
