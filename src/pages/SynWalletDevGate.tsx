import { Navigate } from "react-router-dom";
import { SynWalletProvider } from "../context/SynWalletContext";
import { hasStoredOwnerGrant } from "../lib/ownerAccess";
import { SynWalletPage } from "./SynWallet";
import { CONNECT_WALLET_PATH } from "../config/connectWallet";

/**
 * Archived seed-vault SyN Wallet — owner/dev only.
 * Public SyN Wallet is WalletConnect-only at /wallet.
 */
export function SynWalletDevGate() {
  if (!hasStoredOwnerGrant()) {
    return <Navigate to={CONNECT_WALLET_PATH} replace />;
  }
  return (
    <SynWalletProvider>
      <SynWalletPage />
    </SynWalletProvider>
  );
}
