import { useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isAppKitConfigured } from "../lib/reown/appkitMeta";
import {
  useUnconfiguredSolanaWallet,
  type SolanaWalletApi,
} from "../hooks/useSolanaWallet";
import {
  ConnectedWalletContext,
  type ConnectedWalletContextValue,
} from "./connectedWalletTypes";
import { AppKitWalletTree } from "./AppKitWalletTree";

export type { ConnectedWalletContextValue };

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

function AppKitConnectedWalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import("../lib/reown/appkitConfig")
      .then((m) => m.ensureReownAppKit())
      .then((ok) => {
        if (!cancelled) setReady(ok);
      })
      .catch(() => {
        if (!cancelled) setReady(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return <UnconfiguredConnectedWalletProvider>{children}</UnconfiguredConnectedWalletProvider>;
  }
  return <AppKitWalletTree>{children}</AppKitWalletTree>;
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

/** @deprecated Prefer ConnectedWalletContextValue from this module. */
export type { SolanaWalletApi };
