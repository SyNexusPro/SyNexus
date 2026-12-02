/** Public SyN Wallet — WalletConnect holdings only (no private keys). */
export const CONNECT_WALLET_PATH = "/wallet";

export const CONNECT_WALLET_LABEL = "SyN Wallet";

/** Owner/dev-only archive of the old seed-vault SyN Wallet UI. */
export const SYN_WALLET_DEV_PATH = "/dev/syn-wallet";

/** Public SyN Wallet connects only through WalletConnect. */
export const CONNECT_WALLET_SUPPORTED = ["WalletConnect"] as const;
