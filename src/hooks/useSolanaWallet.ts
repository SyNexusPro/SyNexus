import { useCallback, useState } from "react";
import type { SolanaWalletKind, SolanaWalletProvider, WalletSnapshot } from "../lib/solanaWallet";

export type SolanaWalletOption = { kind: SolanaWalletKind; icon?: string };

export type SolanaWalletApi = {
  available: boolean;
  wallets: SolanaWalletOption[];
  kinds: SolanaWalletKind[];
  address: string | null;
  kind: SolanaWalletKind | null;
  provider: SolanaWalletProvider | null;
  snapshot: WalletSnapshot | null;
  busy: boolean;
  error: string | null;
  connect: (preferred?: SolanaWalletKind) => Promise<void>;
  disconnect: () => Promise<void>;
  refresh: (nextAddress?: string, nextKind?: SolanaWalletKind) => Promise<void>;
  switchWallet?: () => Promise<void>;
  openAccount?: () => Promise<void>;
};

/**
 * Fallback when VITE_WALLETCONNECT_PROJECT_ID is missing — no AppKit hooks, no custody.
 */
export function useUnconfiguredSolanaWallet(): SolanaWalletApi {
  const [error] = useState<string | null>(
    "WalletConnect is not configured. Set VITE_WALLETCONNECT_PROJECT_ID for SyN Wallet.",
  );

  const connect = useCallback(async () => {
    throw new Error(
      "WalletConnect is not configured. Set VITE_WALLETCONNECT_PROJECT_ID for SyN Wallet.",
    );
  }, []);

  const disconnect = useCallback(async () => {
    /* nothing connected */
  }, []);

  const refresh = useCallback(async () => {
    /* nothing connected */
  }, []);

  return {
    available: false,
    wallets: [],
    kinds: [],
    address: null,
    kind: null,
    provider: null,
    snapshot: null,
    busy: false,
    error,
    connect,
    disconnect,
    refresh,
  };
}

/** @deprecated Prefer ConnectedWalletProvider which mounts the AppKit-backed hook when configured. */
export function useSolanaWallet(): SolanaWalletApi {
  return useUnconfiguredSolanaWallet();
}
