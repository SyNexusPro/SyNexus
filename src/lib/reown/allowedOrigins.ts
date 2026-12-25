/**
 * Origins that must stay allowlisted on the Reown / WalletConnect Cloud project
 * that backs VITE_WALLETCONNECT_PROJECT_ID. This is the public project ID surface,
 * not a secret. Preview Vercel hostnames also need a Cloud allowlist entry
 * (`https://*.vercel.app` or the specific preview URL).
 */
export const WALLETCONNECT_ALLOWED_ORIGINS = [
  "https://www.synexus.pro",
  "https://synexus.pro",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
] as const;
