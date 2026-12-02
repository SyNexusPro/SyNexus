/**
 * Non-sensitive connection metadata only — public address + chain label.
 * Never store keys, mnemonics, or session secrets here.
 */

const STORAGE_KEY = "synexus_external_wallet_meta_v1";

export type ExternalWalletMeta = {
  address: string;
  chain: "solana" | "ethereum" | "base";
  connectedAt: number;
  source: "reown-appkit";
};

export function readExternalWalletMeta(): ExternalWalletMeta | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExternalWalletMeta;
    if (!parsed?.address || typeof parsed.address !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeExternalWalletMeta(meta: ExternalWalletMeta | null): void {
  try {
    if (!meta) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        address: meta.address,
        chain: meta.chain,
        connectedAt: meta.connectedAt,
        source: "reown-appkit",
      } satisfies ExternalWalletMeta),
    );
  } catch {
    /* storage blocked */
  }
}
