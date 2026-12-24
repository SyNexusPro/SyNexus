/**
 * What a bare ticker means. Tickers are not unique and anyone can mint a copy,
 * so liquidity alone must never decide which token a symbol refers to.
 */
import { CANONICAL_OTHER, CANONICAL_SOLANA } from "./canonicalTokens.data.js";

const WRAPPED_SOL = "So11111111111111111111111111111111111111112";

export type CanonicalToken =
  | { kind: "solana"; symbol: string; name: string; chain: "solana"; mint: string }
  | { kind: "other"; symbol: string; name: string; chain: string; address: string | null; coingeckoId: string };

export function normalizeTicker(symbol: string | null | undefined): string {
  return (symbol || "").trim().replace(/^\$/, "").toUpperCase();
}

/** Null means the ticker is not in the verified registry. It does not mean the token is unsafe. */
export function canonicalToken(symbol: string | null | undefined): CanonicalToken | null {
  const key = normalizeTicker(symbol);
  if (!key) return null;
  if (key === "SOL" || key === "WSOL") {
    return { kind: "solana", symbol: "SOL", name: "Solana", chain: "solana", mint: WRAPPED_SOL };
  }
  if (Object.hasOwn(CANONICAL_SOLANA, key)) {
    const hit = CANONICAL_SOLANA[key]!;
    return { kind: "solana", symbol: key, name: hit.name, chain: "solana", mint: hit.mint };
  }
  if (Object.hasOwn(CANONICAL_OTHER, key)) {
    const hit = CANONICAL_OTHER[key]!;
    return { kind: "other", symbol: key, name: hit.name, chain: hit.chain, address: hit.address, coingeckoId: hit.id };
  }
  return null;
}

/** True when a Solana token uses a listed ticker but is not the listed asset. */
export function isTickerImpostor(symbol: string | null | undefined, mint: string | null | undefined): boolean {
  const hit = canonicalToken(symbol);
  if (!hit || !mint) return false;
  return hit.kind === "other" || hit.mint !== mint;
}

/** The verified Solana mint for a ticker, if the ticker belongs to a Solana token. */
export function canonicalSolanaMint(symbol: string | null | undefined): string | null {
  const hit = canonicalToken(symbol);
  return hit?.kind === "solana" ? hit.mint : null;
}

/** Reverse lookup for a verified Solana mint. Unknown mints stay unidentified. */
export function canonicalSolanaByMint(mint: string | null | undefined): CanonicalToken | null {
  const value = (mint || "").trim();
  if (!value) return null;
  if (value === WRAPPED_SOL) {
    return { kind: "solana", symbol: "SOL", name: "Solana", chain: "solana", mint: WRAPPED_SOL };
  }
  for (const [symbol, hit] of Object.entries(CANONICAL_SOLANA)) {
    if (hit.mint === value) {
      return { kind: "solana", symbol, name: hit.name, chain: "solana", mint: hit.mint };
    }
  }
  return null;
}
