/**
 * WalletConnect name/icon helpers for SyN Wallet discovery.
 * Public connect path is Reown AppKit (`lib/reown/appkitConfig.ts`).
 * The legacy `@walletconnect/solana-adapter` package (nested AppKit 1.8.x +
 * vulnerable zod) is intentionally not loaded — keeps wallet UX on AppKit.
 */
import type { VersionedTransaction } from "@solana/web3.js";
import { isAppKitConfigured, walletConnectProjectId as appKitProjectId } from "./reown/appkitMeta";
import type { SolanaWalletProvider } from "./solanaWallet";

export const WALLETCONNECT_WALLET_NAME = "WalletConnect";

export const WALLETCONNECT_ICON =
  "data:image/svg+xml;base64," +
  btoa(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#3B99FC"/><path fill="#fff" d="M12.2 15.6c4.3-4.2 11.3-4.2 15.6 0l.5.5c.2.2.2.6 0 .8l-1.8 1.7c-.1.1-.3.1-.4 0l-.7-.7c-3-2.9-7.9-2.9-10.9 0l-.8.8c-.1.1-.3.1-.4 0l-1.8-1.7c-.2-.2-.2-.6 0-.8l.7-.6zm19.3 3.6 1.6 1.6c.2.2.2.6 0 .8l-7.2 7c-.2.2-.6.2-.8 0l-5.1-5c-.1-.1-.1-.1-.2 0l-5.1 5c-.2.2-.6.2-.8 0l-7.2-7c-.2-.2-.2-.6 0-.8l1.6-1.6c.2-.2.6-.2.8 0l5.1 5c.1.1.1.1.2 0l5.1-5c.2-.2.6-.2.8 0l5.1 5c.1.1.1.1.2 0l5.1-5c.2-.2.6-.2.8 0z"/></svg>',
  );

export function walletConnectProjectId(): string {
  return appKitProjectId();
}

export function isWalletConnectConfigured(): boolean {
  return isAppKitConfigured();
}

const LEGACY_RETIRED =
  "Use SyN Wallet (Reown AppKit) to connect. The legacy WalletConnect adapter was retired for security.";

/** @deprecated Prefer Reown AppKit via ConnectedWalletProvider. */
export function createWalletConnectProvider(): SolanaWalletProvider {
  return {
    get publicKey() {
      return null;
    },
    get isConnected() {
      return false;
    },
    connect: async () => {
      throw new Error(LEGACY_RETIRED);
    },
    disconnect: async () => undefined,
    signTransaction: async (_tx: VersionedTransaction) => {
      throw new Error(LEGACY_RETIRED);
    },
  };
}
