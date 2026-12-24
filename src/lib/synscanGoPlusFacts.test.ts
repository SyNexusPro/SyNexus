import assert from "node:assert/strict";
import test from "node:test";
import { analyzeShouldIBuy } from "./shouldIBuy.ts";
import { applySynScanFacts } from "./applySynScanFacts.ts";
import {
  factsFromGoPlus,
  factsFromRugcheck,
  holderReadingsDisagree,
  shareToPct,
} from "./synscanGoPlusFacts.ts";
import type { Token } from "../data/tokens.ts";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function token(partial: Partial<Token> = {}): Token {
  return {
    id: MINT,
    symbol: "BONK",
    name: "Bonk",
    priceUsd: 0.000002,
    change24hPct: 1,
    guardianRisk: "SAFE",
    guardianMessage: "ok",
    liquidityUsd: 200_000,
    volume24hUsd: 80_000,
    mintAddress: MINT,
    ...partial,
  };
}

test("GoPlus holder fractions convert to percentages and never become a guarantee", () => {
  const facts = factsFromGoPlus(MINT, {
    code: 1,
    result: {
      [MINT]: {
        holder_count: "1015310",
        holders: [{ percent: "0.1062" }, { percent: "0.0949" }, { percent: "0.0610" }],
        mintable: { status: "0" },
        freezable: { status: "0" },
      },
    },
  });
  assert.equal(facts.freshness, "LIVE");
  assert.equal(facts.guarantee, false);
  assert.ok(facts.topWalletPct != null && Math.abs(facts.topWalletPct - 10.62) < 0.001);
  assert.ok(facts.top10WalletsPct != null && Math.abs(facts.top10WalletsPct - 26.21) < 0.001);
  assert.equal(facts.riskyMintOrFreezeAuthorityActive, false);
});

test("missing GoPlus holders and authorities stay unavailable", () => {
  const facts = factsFromGoPlus(MINT, { code: 1, result: { [MINT]: { trusted_token: 0 } } });
  assert.equal(facts.topWalletPct, null);
  assert.equal(facts.top10WalletsPct, null);
  assert.equal(facts.riskyMintOrFreezeAuthorityActive, null);
  const dead = factsFromGoPlus(MINT, { code: 0 });
  assert.equal(dead.freshness, "UNAVAILABLE");
  assert.equal(dead.topWalletPct, null);
});

test("RugCheck percents stay on a 0-100 scale and null authority means revoked", () => {
  const facts = factsFromRugcheck({
    topHolders: [{ pct: 10.94 }, { pct: 9.49 }],
    mintAuthority: null,
    freezeAuthority: null,
    totalHolders: 100,
  });
  assert.ok(facts.topWalletPct != null && Math.abs(facts.topWalletPct - 10.94) < 0.001);
  assert.equal(facts.riskyMintOrFreezeAuthorityActive, false);
  assert.equal(facts.guarantee, false);
});

test("applied holder facts can leave a missing-holder watch, and missing facts cannot create OK", () => {
  const bare = token();
  const missing = analyzeShouldIBuy(bare);
  assert.notEqual(missing.verdict, "OK");
  const enriched = applySynScanFacts(
    bare,
    factsFromGoPlus(MINT, {
      code: 1,
      result: {
        [MINT]: {
          holders: [{ percent: "0.08" }, { percent: "0.04" }],
          mintable: { status: "0" },
          freezable: { status: "0" },
        },
      },
    }),
    null,
  );
  assert.ok(enriched.topWalletPct != null);
  const stillMissing = applySynScanFacts(bare, factsFromGoPlus(MINT, { code: 0 }), factsFromRugcheck(null));
  assert.equal(stillMissing.topWalletPct ?? null, null);
  assert.notEqual(analyzeShouldIBuy(stillMissing).verdict, "OK");
});

test("independent holder readings that diverge by more than five points are a disagreement", () => {
  assert.equal(holderReadingsDisagree(10.62, 10.94), false);
  assert.equal(holderReadingsDisagree(10.62, 22), true);
  assert.equal(shareToPct("0.1062", "fraction"), 10.62);
});
