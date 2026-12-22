import { memo, useLayoutEffect, useMemo } from "react";
import { buildConnectedWalletBrief } from "../lib/connectedWalletBrief";
import { useAppKitSolanaWallet } from "../hooks/useAppKitSolanaWallet";
import type { ConnectedWalletContextValue } from "./connectedWalletTypes";

/**
 * Mount only after ensureReownAppKit() resolves — pulls the Reown react hooks chunk.
 * Renders nothing and reports the wallet upward, so the app is never remounted when AppKit is ready.
 * memo: the parent re-renders on every report, and that must not re-run these hooks.
 */
export const AppKitWalletBridge = memo(function AppKitWalletBridge({
  onWallet,
}: {
  onWallet: (value: ConnectedWalletContextValue) => void;
}) {
  const wallet = useAppKitSolanaWallet();
  const value = useMemo<ConnectedWalletContextValue>(
    () => ({
      ...wallet,
      connected: Boolean(wallet.address),
      walletBrief: buildConnectedWalletBrief(wallet.snapshot, wallet.kind),
    }),
    [wallet],
  );
  useLayoutEffect(() => onWallet(value), [onWallet, value]);
  return null;
});
