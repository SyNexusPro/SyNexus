import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Keypair } from "@solana/web3.js";
import {
  keypairFromMnemonic,
  keypairFromSecretBase58,
} from "../lib/synWallet/crypto";
import {
  destroyWalletVault,
  hasWalletVault,
  readWalletMeta,
  unlockWalletVault,
  type SynWalletMeta,
} from "../lib/synWallet/vault";

type SynWalletContextValue = {
  ready: boolean;
  hasVault: boolean;
  meta: SynWalletMeta | null;
  unlocked: boolean;
  keypair: Keypair | null;
  publicKey: string | null;
  createWallet: (pin: string) => Promise<{ mnemonic: string; publicKey: string }>;
  importWallet: (mnemonic: string, pin: string) => Promise<string>;
  unlock: (pin: string) => Promise<void>;
  lock: () => void;
  wipe: () => Promise<void>;
};

const SynWalletContext = createContext<SynWalletContextValue | null>(null);

export function SynWalletProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [hasVault, setHasVault] = useState(false);
  const [meta, setMeta] = useState<SynWalletMeta | null>(null);
  const [keypair, setKeypair] = useState<Keypair | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [exists, storedMeta] = await Promise.all([hasWalletVault(), readWalletMeta()]);
      if (cancelled) return;
      setHasVault(exists);
      setMeta(storedMeta);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const createWallet = useCallback(async (_pin: string) => {
    throw new Error(
      "Local wallet creation is disabled. Use SyN Wallet at /wallet with WalletConnect (Reown AppKit).",
    );
  }, []);

  const importWallet = useCallback(async (_mnemonic: string, _pin: string) => {
    throw new Error(
      "Local wallet import is disabled. Use SyN Wallet at /wallet with WalletConnect (Reown AppKit).",
    );
  }, []);

  const unlock = useCallback(async (pin: string) => {
    const { secrets, meta: unlockedMeta } = await unlockWalletVault(pin);
    const kp = secrets.mnemonic
      ? keypairFromMnemonic(secrets.mnemonic)
      : keypairFromSecretBase58(secrets.secretKeyBase58);
    setMeta(unlockedMeta);
    setHasVault(true);
    setKeypair(kp);
  }, []);

  const lock = useCallback(() => {
    setKeypair(null);
  }, []);

  const wipe = useCallback(async () => {
    await destroyWalletVault();
    setKeypair(null);
    setMeta(null);
    setHasVault(false);
  }, []);

  const value = useMemo<SynWalletContextValue>(
    () => ({
      ready,
      hasVault,
      meta,
      unlocked: Boolean(keypair),
      keypair,
      publicKey: keypair?.publicKey.toBase58() ?? meta?.publicKey ?? null,
      createWallet,
      importWallet,
      unlock,
      lock,
      wipe,
    }),
    [ready, hasVault, meta, keypair, createWallet, importWallet, unlock, lock, wipe],
  );

  return <SynWalletContext.Provider value={value}>{children}</SynWalletContext.Provider>;
}

export function useSynWallet(): SynWalletContextValue {
  const ctx = useContext(SynWalletContext);
  if (!ctx) throw new Error("useSynWallet must be used inside SynWalletProvider");
  return ctx;
}
