/**
 * Reown AppKit — non-custodial external wallet connect for SyN Wallet.
 * Solana first. Ethereum / Base can join later via `futureEvmNetworks` + a wagmi adapter
 * without replacing the /wallet dashboard.
 *
 * Email / social / embedded wallets stay OFF. Keys never touch SyNexus.
 * Heavy SDK modules load only when initReownAppKit() runs (wallet routes).
 */
import type { AppKitNetwork } from "@reown/appkit/networks";
import { FEATURED_SOLANA_WALLET_IDS } from "./featuredWallets";
import { isAppKitConfigured, walletConnectProjectId } from "./appkitMeta";

const ULTRAVIOLET = "#8B00FF";

export { FEATURED_SOLANA_WALLET_IDS, isAppKitConfigured, walletConnectProjectId };

/** Reserved for a later EVM pass — not passed into createAppKit until wagmi adapter ships. */
export const futureEvmNetworks: AppKitNetwork[] = [];

let initialized = false;
let initPromise: Promise<boolean> | null = null;

export function initReownAppKit(): boolean {
  if (initialized) return true;
  if (typeof window === "undefined") return false;
  const projectId = walletConnectProjectId();
  if (!projectId) return false;

  // Sync path used when the SDK is already in memory after the first async warm.
  if (!initPromise) {
    initPromise = warmAppKit(projectId);
  }
  return initialized;
}

/** Prefer this from React effects so the Reown chunk stays out of the boot graph. */
export function ensureReownAppKit(): Promise<boolean> {
  if (initialized) return Promise.resolve(true);
  if (typeof window === "undefined") return Promise.resolve(false);
  const projectId = walletConnectProjectId();
  if (!projectId) return Promise.resolve(false);
  if (!initPromise) initPromise = warmAppKit(projectId);
  return initPromise;
}

async function warmAppKit(projectId: string): Promise<boolean> {
  if (initialized) return true;
  const [{ createAppKit }, { SolanaAdapter }, networks] = await Promise.all([
    import("@reown/appkit/react"),
    import("@reown/appkit-adapter-solana/react"),
    import("@reown/appkit/networks"),
  ]);

  const origin = window.location.origin;
  const cluster = (import.meta.env.VITE_SOLANA_CLUSTER ?? "mainnet-beta").toLowerCase();
  const solanaNetworks = (cluster.includes("devnet")
    ? [networks.solanaDevnet, networks.solana]
    : [networks.solana, networks.solanaDevnet]) as [AppKitNetwork, ...AppKitNetwork[]];

  const solanaAdapter = new SolanaAdapter({
    registerWalletStandard: true,
  });

  createAppKit({
    adapters: [solanaAdapter],
    networks: solanaNetworks,
    defaultNetwork: solanaNetworks[0],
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
      connectMethodsOrder: ["wallet"],
    },
    allowUnsupportedChain: false,
  });

  initialized = true;
  return true;
}
