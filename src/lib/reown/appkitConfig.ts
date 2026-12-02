/**
 * Reown AppKit — non-custodial external wallet connect for SyN Wallet.
 * Solana first. Ethereum / Base can join later via `futureEvmNetworks` + a wagmi adapter
 * without replacing the /wallet dashboard.
 *
 * Email / social / embedded wallets stay OFF. Keys never touch SyNexus.
 * SolanaAdapter.watchStandard already discovers Phantom / Solflare / Backpack via Wallet Standard —
 * no duplicate @solana/wallet-adapter-wallets install.
 */
import { createAppKit } from "@reown/appkit/react";
import { SolanaAdapter } from "@reown/appkit-adapter-solana/react";
import { solana, solanaDevnet } from "@reown/appkit/networks";
import type { AppKitNetwork } from "@reown/appkit/networks";
import { FEATURED_SOLANA_WALLET_IDS } from "./featuredWallets";

const ULTRAVIOLET = "#8B00FF";

export { FEATURED_SOLANA_WALLET_IDS };

export function walletConnectProjectId(): string {
  return (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? "").trim();
}

export function isAppKitConfigured(): boolean {
  return walletConnectProjectId().length >= 8;
}

/** Reserved for a later EVM pass — not passed into createAppKit until wagmi adapter ships. */
export const futureEvmNetworks: AppKitNetwork[] = [];

const solanaAdapter = new SolanaAdapter({
  /** Registers WalletConnect itself under Wallet Standard for other Solana dApps on the page. */
  registerWalletStandard: true,
});

let initialized = false;

export function initReownAppKit(): boolean {
  if (initialized) return true;
  if (typeof window === "undefined") return false;
  const projectId = walletConnectProjectId();
  if (!projectId) return false;

  const origin = window.location.origin;
  const cluster = (import.meta.env.VITE_SOLANA_CLUSTER ?? "mainnet-beta").toLowerCase();
  const networks = (cluster.includes("devnet")
    ? [solanaDevnet, solana]
    : [solana, solanaDevnet]) as [AppKitNetwork, ...AppKitNetwork[]];

  createAppKit({
    adapters: [solanaAdapter],
    networks,
    defaultNetwork: networks[0],
    projectId,
    metadata: {
      name: "SyNexus",
      description: "Non-custodial SyN Wallet — connect, hold, scan. Keys stay in your wallet.",
      url: origin,
      icons: [`${origin}/synexus-symbol.png`],
    },
    featuredWalletIds: [...FEATURED_SOLANA_WALLET_IDS],
    themeMode: "dark",
    themeVariables: {
      "--w3m-accent": ULTRAVIOLET,
      "--apkt-accent": ULTRAVIOLET,
      "--w3m-color-mix": "#000000",
      "--w3m-color-mix-strength": 40,
      "--w3m-border-radius-master": "2px",
    },
    features: {
      analytics: false,
      email: false,
      socials: false,
      swaps: false,
      onramp: false,
      /** Wallet-only connect sheet — no email/social custodial rails. */
      connectMethodsOrder: ["wallet"],
    },
    allowUnsupportedChain: false,
  });

  initialized = true;
  return true;
}
