import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  bestPairByMint,
  buildDexMarketBrief,
  dexscreenerApiBase,
  dexUrl,
  expireDexScreenerFreshCacheForTest,
  fetchPairsForToken,
  pairsFromDexPayload,
  pickBestPair,
  resetDexScreenerClientState,
  searchDexPairs,
} from "./dexscreener.js";

describe("dexscreener client", () => {
  beforeEach(() => {
    resetDexScreenerClientState();
  });

  it("reads DEXSCREENER_API_URL and rejects non-https overrides", () => {
    assert.equal(
      dexscreenerApiBase({ DEXSCREENER_API_URL: "https://api.dexscreener.com/" }),
      "https://api.dexscreener.com",
    );
    assert.equal(dexscreenerApiBase({ DEXSCREENER_API_URL: "http://evil.example" }), "https://api.dexscreener.com");
    assert.equal(dexUrl("/tokens/v1/solana/x"), "https://api.dexscreener.com/tokens/v1/solana/x");
  });

  it("parses pair payloads and picks Solana by liquidity", () => {
    const pairs = pairsFromDexPayload({
      pairs: [
        { chainId: "ethereum", liquidity: { usd: 9_000_000 }, baseToken: { address: "0x1", symbol: "A" } },
        { chainId: "solana", liquidity: { usd: 50_000 }, volume: { h24: 1 }, baseToken: { address: "mintA", symbol: "A" } },
        { chainId: "solana", liquidity: { usd: 200_000 }, volume: { h24: 2 }, baseToken: { address: "mintA", symbol: "A" } },
      ],
    });
    const best = pickBestPair(pairs, "solana");
    assert.equal(best?.liquidity?.usd, 200_000);
    const byMint = bestPairByMint(pairs);
    assert.equal(byMint.get("mintA")?.liquidity?.usd, 200_000);
  });

  it("failsover token pair endpoints and builds a market brief", async () => {
    const calls: string[] = [];
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("/tokens/v1/")) {
        return new Response("no", { status: 500 });
      }
      if (url.includes("/token-pairs/v1/")) {
        return new Response(
          JSON.stringify([
            {
              chainId: "solana",
              dexId: "raydium",
              priceUsd: "1.25",
              liquidity: { usd: 80_000 },
              volume: { h24: 12_000 },
              priceChange: { h24: 4 },
              txns: { h24: { buys: 10, sells: 4 } },
              boosts: { active: 2 },
              baseToken: { address: "Mint111111111111111111111111111111111111111", symbol: "TEST", name: "Test" },
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("/token-boosts/") || url.includes("/orders/v1/")) {
        return new Response(JSON.stringify([]), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("no", { status: 404 });
    };

    const pairs = await fetchPairsForToken(
      "Mint111111111111111111111111111111111111111",
      "solana",
      fetchImpl,
    );
    assert.equal(pairs.length, 1);
    assert.ok(calls.some((u) => u.includes("/tokens/v1/")));
    assert.ok(calls.some((u) => u.includes("/token-pairs/v1/")));

    resetDexScreenerClientState();
    const brief = await buildDexMarketBrief({
      address: "Mint111111111111111111111111111111111111111",
      chainId: "solana",
      fetchImpl,
    });
    assert.equal(brief.ok, true);
    assert.equal(brief.freshness, "LIVE");
    assert.equal(brief.liveTrading, false);
    assert.match(brief.summary, /priceUsd=1\.25/);
    assert.match(brief.summary, /boostActive=2/);
  });

  it("returns the last measured payload when DexScreener rate-limits a repeated read", async () => {
    let calls = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (async () => {
      calls += 1;
      if (calls === 1) {
        return new Response(JSON.stringify({ pairs: [{ chainId: "solana", priceUsd: "1.5" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("slow down", { status: 429, headers: { "retry-after": "0" } });
    }) as typeof fetch;
    try {
      const { fetchDexJson } = await import("./dexscreener.js");
      const first = await fetchDexJson("https://api.dexscreener.com/latest/dex/tokens/MintCache");
      expireDexScreenerFreshCacheForTest();
      const second = await fetchDexJson("https://api.dexscreener.com/latest/dex/tokens/MintCache");
      assert.deepEqual(second, first);
      assert.ok(calls >= 2);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("search returns empty on hard failure without throwing", async () => {
    const fetchImpl: typeof fetch = async () => new Response("no", { status: 503 });
    const pairs = await searchDexPairs("SOL", fetchImpl);
    assert.deepEqual(pairs, []);
  });
});
