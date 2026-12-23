/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  // Server-only Birdeye keys stay in BIRDEYE_API_KEY on the server, never VITE_.
  readonly VITE_SOLANA_RPC_URL?: string;
  /** Reown AppKit / WalletConnect Cloud project ID (public, domain-allowlisted). Required for SyN Wallet. */
  readonly VITE_WALLETCONNECT_PROJECT_ID?: string;
  /** In-app Trade/Swap. Must be the string "true" to include the /trade route. Default off. */
  readonly VITE_TRADING_ENABLED?: string;
  /** Second flag required to show Trade on native Android (Play Store stays intelligence-only). */
  readonly VITE_TRADING_ANDROID?: string;
  /** Jupiter platform-fee token account. Never a private key. */
  readonly VITE_JUPITER_FEE_ACCOUNT?: string;
  /** Optional affiliate payout portal URL. Not a subscription checkout. */
  readonly VITE_AFFILIATE_PAYOUT_URL?: string;
  /** Google Analytics 4 measurement ID (e.g. G-XXXXXXXXXX). */
  readonly VITE_GA_MEASUREMENT_ID?: string;
  /** AdSense home display unit slot ID (numeric string from AdSense dashboard). */
  readonly VITE_ADSENSE_HOME_SLOT?: string;
  /** Optional WebAuthn passkeys. Supabase phone MFA is the required AAL2 method. */
  readonly VITE_SYNEXUS_PASSKEYS?: string;
  /** Cloudflare Turnstile site key (public). Secret stays TURNSTILE_SECRET_KEY server-only. */
  readonly VITE_TURNSTILE_SITE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
