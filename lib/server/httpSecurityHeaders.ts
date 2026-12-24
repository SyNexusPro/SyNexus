/**
 * Baseline HTTP security headers for API + static surfaces.
 * CSP stays permissive enough for WebRTC, wallets, GA, ads, and Turnstile —
 * tighten further only with an authorized staging pass.
 */

export type HeaderMap = Record<string, string>;

export const SECURITY_HEADERS: HeaderMap = {
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy":
    "camera=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "X-DNS-Prefetch-Control": "off",
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "upgrade-insecure-requests",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://pagead2.googlesyndication.com https://challenges.cloudflare.com https://cdn.jsdelivr.net https://*.walletconnect.com https://*.walletconnect.org https://*.reown.com",
    "connect-src 'self' https: wss: blob:",
    "frame-src 'self' https://challenges.cloudflare.com https://*.walletconnect.com https://*.walletconnect.org https://verify.walletconnect.com https://verify.walletconnect.org https://*.reown.com https://js.stripe.com",
    "worker-src 'self' blob:",
  ].join("; "),
};

export function applySecurityHeaders(res: {
  setHeader: (name: string, value: string) => void;
  getHeader?: (name: string) => number | string | string[] | undefined;
}): void {
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    const existing = res.getHeader?.(name);
    if (existing !== undefined && existing !== null && existing !== "") continue;
    res.setHeader(name, value);
  }
}
