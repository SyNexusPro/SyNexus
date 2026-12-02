import { useCallback, useEffect, useMemo, useState } from "react";
import {
  useAppKit,
  useAppKitAccount,
  useAppKitProvider,
  useDisconnect,
} from "@reown/appkit/react";
import type { Provider as SolanaAppKitProvider } from "@reown/appkit-utils/solana";
import type { VersionedTransaction } from "@solana/web3.js";
import { writeExternalWalletMeta } from "../lib/reown/connectionMeta";
import {
  fetchWalletSnapshot,
  type SolanaWalletKind,
  type SolanaWalletProvider,
  type WalletSnapshot,
} from "../lib/solanaWallet";
import type { SolanaWalletOption } from "./useSolanaWallet";

function adaptAppKitProvider(walletProvider: SolanaAppKitProvider | undefined): SolanaWalletProvider | null {
  if (!walletProvider) return null;
  return {
    publicKey: walletProvider.publicKey
      ? { toString: () => walletProvider.publicKey?.toString() ?? "" }
      : null,
    isConnected: Boolean(walletProvider.publicKey),
    connect: async () => {
      const key = walletProvider.publicKey;
      if (!key) throw new Error("Wallet is not connected.");
      return { publicKey: key };
    },
    disconnect: async () => {
      /* AppKit disconnect handles session teardown */
    },
    signAndSendTransaction: async (tx: VersionedTransaction) => {
      const signature = await walletProvider.signAndSendTransaction(tx);
      const sig = typeof signature === "string" ? signature : String(signature);
      if (!sig) throw new Error("Wallet did not return a signature.");
      return { signature: sig };
    },
    signTransaction: async (tx: VersionedTransaction) => walletProvider.signTransaction(tx),
  };
}

/** AppKit-backed SyN Wallet hook — only mount when createAppKit has run. */
export function useAppKitSolanaWallet() {
  const { open } = useAppKit();
  const { disconnect: appKitDisconnect } = useDisconnect();
  const { address, isConnected, status } = useAppKitAccount({ namespace: "solana" });
  const { walletProvider } = useAppKitProvider<SolanaAppKitProvider>("solana");

  const [snapshot, setSnapshot] = useState<WalletSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const provider = useMemo(() => adaptAppKitProvider(walletProvider), [walletProvider]);
  const kind: SolanaWalletKind | null = isConnected && address ? "WalletConnect" : null;
  const wallets: SolanaWalletOption[] = [{ kind: "WalletConnect" }];

  const refresh = useCallback(
    async (nextAddress?: string, nextKind?: SolanaWalletKind) => {
      const addr = nextAddress ?? address ?? null;
      const k = nextKind ?? kind;
      if (!addr || !k) return;
      try {
        const snap = await fetchWalletSnapshot(addr, k);
        setSnapshot(snap);
        writeExternalWalletMeta({
          address: addr,
          chain: "solana",
          connectedAt: Date.now(),
          source: "reown-appkit",
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not load balances.");
      }
    },
    [address, kind],
  );

  const connect = useCallback(async (_preferred?: SolanaWalletKind) => {
    setBusy(true);
    setError(null);
    try {
      await open({ view: "Connect", namespace: "solana" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Wallet connection failed.");
    } finally {
      setBusy(false);
    }
  }, [open]);

  const disconnect = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await appKitDisconnect();
      writeExternalWalletMeta(null);
      setSnapshot(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Disconnect failed.");
    } finally {
      setBusy(false);
    }
  }, [appKitDisconnect]);

  const switchWallet = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      await open({ view: "Account", namespace: "solana" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open wallet switcher.");
    } finally {
      setBusy(false);
    }
  }, [open]);

  useEffect(() => {
    if (!address || !isConnected) {
      setSnapshot(null);
      return;
    }
    void refresh(address, "WalletConnect");
  }, [address, isConnected, refresh]);

  return {
    available: true,
    wallets,
    kinds: wallets.map((w) => w.kind),
    address: isConnected ? address ?? null : null,
    kind,
    provider,
    snapshot,
    busy: busy || status === "connecting" || status === "reconnecting",
    error,
    connect,
    disconnect,
    refresh,
    switchWallet,
    openAccount: switchWallet,
  };
}
