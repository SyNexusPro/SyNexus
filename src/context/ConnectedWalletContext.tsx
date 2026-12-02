import { createContext, useContext, useMemo, type ReactNode } from "react";
import { isAppKitConfigured, initReownAppKit } from "../lib/reown/appkitConfig";
import { buildConnectedWalletBrief } from "../lib/connectedWalletBrief";
import { useAppKitSolanaWallet } from "../hooks/useAppKitSolanaWallet";
import {
  useUnconfiguredSolanaWallet,
  type SolanaWalletApi,
} from "../hooks/useSolanaWallet";

type ConnectedWalletContextValue = SolanaWalletApi & {
  /** Convenience: true when a public address is connected. */
  connected: boolean;
  /** Non-sensitive Hera context — public address + holdings only. */
  walletBrief: string | null;
};

const ConnectedWalletContext = createContext<ConnectedWalletContextValue | null>(null);

function AppKitConnectedWalletProvider({ children }: { children: ReactNode }) {
  initReownAppKit();
  const wallet = useAppKitSolanaWallet();
  const value = useMemo<ConnectedWalletContextValue>(
    () => ({
      ...wallet,
      connected: Boolean(wallet.address),
      walletBrief: buildConnectedWalletBrief(wallet.snapshot, wallet.kind),
    }),
    [wallet],
  );
  return <ConnectedWalletContext.Provider value={value}>{children}</ConnectedWalletContext.Provider>;
}

function UnconfiguredConnectedWalletProvider({ children }: { children: ReactNode }) {
  const wallet = useUnconfiguredSolanaWallet();
  const value = useMemo<ConnectedWalletContextValue>(
    () => ({
      ...wallet,
      connected: false,
      walletBrief: null,
    }),
    [wallet],
  );
  return <ConnectedWalletContext.Provider value={value}>{children}</ConnectedWalletContext.Provider>;
}

export function ConnectedWalletProvider({ children }: { children: ReactNode }) {
  if (!isAppKitConfigured()) {
    return <UnconfiguredConnectedWalletProvider>{children}</UnconfiguredConnectedWalletProvider>;
  }
  return <AppKitConnectedWalletProvider>{children}</AppKitConnectedWalletProvider>;
}

export function useConnectedWallet(): ConnectedWalletContextValue {
  const ctx = useContext(ConnectedWalletContext);
  if (!ctx) {
    throw new Error("useConnectedWallet requires ConnectedWalletProvider");
  }
  return ctx;
}

/** Safe for sheets that may render outside the provider tree. */
export function useConnectedWalletOptional(): ConnectedWalletContextValue | null {
  return useContext(ConnectedWalletContext);
}
