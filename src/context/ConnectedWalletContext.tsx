import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isAppKitConfigured } from "../lib/reown/appkitMeta";
import {
  useUnconfiguredSolanaWallet,
  type SolanaWalletApi,
} from "../hooks/useSolanaWallet";
import {
  ConnectedWalletContext,
  type ConnectedWalletContextValue,
} from "./connectedWalletTypes";
import { AppKitWalletBridge } from "./AppKitWalletTree";

const LOAD_FAILED = "The wallet connector could not load. Check your connection and reload the page.";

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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wallet, setWallet] = useState<ConnectedWalletContextValue | null>(null);
  const walletRef = useRef<ConnectedWalletContextValue | null>(null);
  const waiting = useRef<Array<(value: ConnectedWalletContextValue | null) => void>>([]);
  const fallback = useUnconfiguredSolanaWallet();

  const onWallet = useCallback((value: ConnectedWalletContextValue) => {
    walletRef.current = value;
    setWallet(value);
    waiting.current.splice(0).forEach((resolve) => resolve(value));
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fail = () => {
      if (cancelled) return;
      setLoadError(LOAD_FAILED);
      waiting.current.splice(0).forEach((resolve) => resolve(null));
    };
    void import("../lib/reown/appkitConfig")
      .then((m) => m.ensureReownAppKit())
      .then((ok) => {
        if (!ok) fail();
        else if (!cancelled) setReady(true);
      })
      .catch(fail);
    return () => {
      cancelled = true;
    };
  }, []);

  /** A tap while the wallet library is still loading waits for it instead of failing. */
  const connectWhenReady = useCallback<ConnectedWalletContextValue["connect"]>(
    async (preferred) => {
      if (loadError) throw new Error(loadError);
      const loaded =
        walletRef.current ??
        (await new Promise<ConnectedWalletContextValue | null>((resolve) => waiting.current.push(resolve)));
      if (!loaded) throw new Error(LOAD_FAILED);
      await loaded.connect(preferred);
    },
    [loadError],
  );

  const loading = useMemo<ConnectedWalletContextValue>(
    () => ({
      ...fallback,
      available: !loadError,
      error: loadError,
      connect: connectWhenReady,
      connected: false,
      walletBrief: null,
    }),
    [fallback, loadError, connectWhenReady],
  );

  return (
    <ConnectedWalletContext.Provider value={wallet ?? loading}>
      {children}
      {ready ? <AppKitWalletBridge onWallet={onWallet} /> : null}
    </ConnectedWalletContext.Provider>
  );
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
