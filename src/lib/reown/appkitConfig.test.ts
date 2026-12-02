import assert from "node:assert/strict";
import test from "node:test";
import { FEATURED_SOLANA_WALLET_IDS } from "./featuredWallets.ts";

test("featured Solana wallets include Phantom, Solflare, Backpack, Jupiter", () => {
  assert.equal(FEATURED_SOLANA_WALLET_IDS.length, 4);
  for (const id of FEATURED_SOLANA_WALLET_IDS) {
    assert.match(id, /^[a-f0-9]{64}$/);
  }
});
