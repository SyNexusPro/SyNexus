import assert from "node:assert/strict";
import test from "node:test";
import { mergeResolvedTokens } from "./mergeResolvedTokens.ts";
import { canonicalSolanaByMint } from "./canonicalTokens.ts";
import type { UniversalToken } from "./universalToken.ts";

function row(partial: Partial<UniversalToken> & Pick<UniversalToken, "source" | "liquidityUsd">): UniversalToken {
  return {
    chain: "solana",
    mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    pool: partial.pool ?? "pool",
    exchange: partial.exchange ?? "dex",
    symbol: "BONK",
    name: "Bonk",
    priceUsd: 0.000002,
    change24hPct: 1,
    volume24hUsd: partial.volume24hUsd ?? 1000,
    marketCapUsd: 1,
    sources: [partial.source],
    fetchedAt: 1,
    confidence: 0.6,
    ...partial,
  };
}

test("a thinner later liquidity reading cannot replace a deeper measured pool", () => {
  const merged = mergeResolvedTokens([
    row({ source: "dexscreener", liquidityUsd: 204_271, volume24hUsd: 65_564, pool: "deep" }),
    row({ source: "geckoterminal", liquidityUsd: 191.36, volume24hUsd: 12, pool: "thin" }),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0]?.liquidityUsd, 204_271);
  assert.equal(merged[0]?.volume24hUsd, 65_564);
  assert.equal(merged[0]?.pool, "deep");
});

test("a verified mint can be identified from the canonical registry without inventing liquidity", () => {
  const hit = canonicalSolanaByMint("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
  assert.equal(hit?.kind, "solana");
  assert.equal(hit?.symbol, "BONK");
  assert.equal(canonicalSolanaByMint("11111111111111111111111111111111"), null);
});
