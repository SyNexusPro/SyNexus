/** Lightweight AppKit flags — no Reown SDK imports (keeps boot bundle small). */

export function walletConnectProjectId(): string {
  return (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID ?? "").trim();
}

export function isAppKitConfigured(): boolean {
  return walletConnectProjectId().length >= 8;
}
