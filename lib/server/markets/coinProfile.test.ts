import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { clearCoinProfileCache, loadCoinProfile } from "./coinProfile.js";

const SYNEXUS = "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump";
const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  clearCoinProfileCache();
});

describe("coin profile identity", () => {
  it("refuses ticker-only lookups including SYN", async () => {
    await assert.rejects(() => loadCoinProfile({ q: "SYN" }), /Verified data unavailable/);
  });

  it("does not attach Synapse metadata to the SyNexus mint", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes(`/coins/solana/contract/${SYNEXUS}`)) {
        return new Response(JSON.stringify({ error: "coin not found" }), { status: 404 });
      }
      if (url.includes("/search?")) {
        throw new Error("ticker search must not run for a mint lookup");
      }
      return new Response("no", { status: 500 });
    }) as typeof fetch;

    await assert.rejects(
      () => loadCoinProfile({ chain: "solana", contract: SYNEXUS }),
      /Coin contract 404/,
    );
  });

  it("rejects a CoinGecko contract payload whose platform address does not match", async () => {
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          id: "synapse-2",
          symbol: "syn",
          name: "Synapse",
          platforms: { ethereum: "0x0f2d719407fdbeff09d87557abb7232601fd9f29" },
          description: { en: "Synapse is a cross-chain protocol." },
          categories: ["Ethereum Ecosystem"],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;

    await assert.rejects(
      () => loadCoinProfile({ chain: "solana", contract: SYNEXUS }),
      /identity mismatch/,
    );
  });

  it("accepts an exact CoinGecko id and caches by id", async () => {
    let calls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls += 1;
      const url = String(input);
      assert.match(url, /\/coins\/bitcoin\?/);
      return new Response(
        JSON.stringify({
          id: "bitcoin",
          symbol: "btc",
          name: "Bitcoin",
          platforms: {},
          description: { en: "Bitcoin is a cryptocurrency." },
          market_data: { current_price: { usd: 100000 } },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }) as typeof fetch;

    const first = await loadCoinProfile({ id: "bitcoin" });
    const second = await loadCoinProfile({ id: "bitcoin" });
    assert.equal(first.id, "bitcoin");
    assert.equal(second.name, "Bitcoin");
    assert.equal(calls, 1);
  });
});
