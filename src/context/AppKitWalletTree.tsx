import { useMemo, type ReactNode } from "react";
import { buildConnectedWalletBrief } from "../lib/connectedWalletBrief";
import { useAppKitSolanaWallet } from "../hooks/useAppKitSolanaWallet";
import type { ConnectedWalletContextValue } from "./connectedWalletTypes";
import { ConnectedWalletContext } from "./connectedWalletTypes";

/** Mount only after ensureReownAppKit() resolves — pulls the Reown react hooks chunk. */
export function AppKitWalletTree({ children }: { children: ReactNode }) {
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
