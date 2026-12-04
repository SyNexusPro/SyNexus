import { createContext } from "react";
import type { SolanaWalletApi } from "../hooks/useSolanaWallet";

export type ConnectedWalletContextValue = SolanaWalletApi & {
  connected: boolean;
  walletBrief: string | null;
};

export const ConnectedWalletContext = createContext<ConnectedWalletContextValue | null>(null);
