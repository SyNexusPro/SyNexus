import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { CANONICAL_OTHER, CANONICAL_SOLANA } from "../../../src/lib/token/canonicalTokens.data.js";
import { canonicalSolanaMint, canonicalToken, isTickerImpostor } from "../../../src/lib/token/canonicalTokens.js";
import { fetchVerifiedTokenSnapshot } from "./liveTokenIntel.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const FAKE_BONK = "BonkUg9t46HnxF4erZzmnB4Ae6oEcDS4V66zqUoUhwWY";
const realFetch = globalThis.fetch;

function pair(address: string, symbol: string, liquidity: number) {
  return {
    chainId: "solana",
    dexId: "raydium",
    priceUsd: "1",
    liquidity: { usd: liquidity },
    baseToken: { address, symbol, name: symbol },
  };
}

function stub(pairs: unknown[], gecko: unknown = {}): string[] {
  const urls: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : String(input);
    urls.push(url);
    const body = url.includes("coingecko") ? gecko : url.includes("/tokens/v1/") ? pairs : { pairs };
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return urls;
}

afterEach(() => {
  globalThis.fetch = realFetch;
});

describe("canonical token registry", () => {
  it("pins BONK and accepts common ticker spellings", () => {
    for (const ticker of ["BONK", "bonk", "$Bonk", " BONK "]) assert.equal(canonicalSolanaMint(ticker), BONK);
  });

  it("holds more than 100 assets with well-formed, unique Solana mints", () => {
    const mints = Object.values(CANONICAL_SOLANA).map((token) => token.mint);
    assert.ok(mints.length >= 100);
    assert.equal(new Set(mints).size, mints.length);
    for (const mint of mints) assert.match(mint, /^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
    for (const symbol of Object.keys(CANONICAL_SOLANA)) assert.equal(symbol in CANONICAL_OTHER, false);
  });

  it("never maps a non-Solana major to a Solana mint", () => {
    for (const ticker of ["BTC", "ETH", "XRP", "DOGE", "SUI"]) {
      assert.equal(canonicalSolanaMint(ticker), null);
      assert.equal(canonicalToken(ticker)?.kind, "other");
    }
  });

  it("does not resolve inherited object keys or unknown tickers", () => {
    for (const ticker of ["constructor", "__proto__", "NOTAREALTICKER", ""]) assert.equal(canonicalToken(ticker), null);
  });
});

describe("live token snapshot identity", () => {
  it("answers $BONK with the verified mint even when a copy has more liquidity", async () => {
    stub([pair(FAKE_BONK, "Bonk", 90_000_000), pair(BONK, "Bonk", 1_000)]);
    const { meta } = await fetchVerifiedTokenSnapshot({ symbol: "BONK" });
    assert.equal(meta.ok, true);
    assert.equal(meta.mint, BONK);
    assert.equal(meta.chain, "solana");
    assert.equal(meta.identityVerified, true);
  });

  it("fails closed when only a copy of a verified ticker is returned", async () => {
    stub([pair(FAKE_BONK, "Bonk", 90_000_000)]);
    const { meta } = await fetchVerifiedTokenSnapshot({ symbol: "BONK" });
    assert.notEqual(meta.mint, FAKE_BONK);
  });

  it("prices BTC as Bitcoin and never searches Solana for it", async () => {
    const urls = stub([pair(FAKE_BONK, "BTC", 5_000_000)], { bitcoin: { usd: 100_000 } });
    const { meta } = await fetchVerifiedTokenSnapshot({ symbol: "BTC" });
    assert.equal(meta.name, "Bitcoin");
    assert.equal(meta.chain, "bitcoin");
    assert.equal(meta.mint, undefined);
    assert.equal(urls.some((url) => url.includes("dexscreener")), false);
  });

  it("refuses an unlisted ticker instead of picking a mint by liquidity", async () => {
    const urls = stub([pair("A".repeat(40), "ZZTEST", 10), pair("B".repeat(40), "ZZTEST", 20)]);
    const { meta, brief } = await fetchVerifiedTokenSnapshot({ symbol: "ZZTEST" });
    assert.equal(meta.ok, false);
    assert.equal(meta.mint, undefined);
    assert.match(brief, /not a verified identity/);
    assert.equal(urls.some((url) => url.includes("dexscreener")), false);
  });

  it("does not treat ticker SYN as the SyNexus mint", async () => {
    const urls = stub([pair("9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump", "SYN", 10)]);
    const { meta, brief } = await fetchVerifiedTokenSnapshot({ symbol: "SYN" });
    assert.equal(meta.ok, false);
    assert.notEqual(meta.mint, "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump");
    assert.match(brief, /not a verified identity/);
    assert.equal(urls.some((url) => url.includes("dexscreener")), false);
  });

  it("returns nothing rather than an unrelated token", async () => {
    stub([pair("C".repeat(40), "OTHER", 1_000_000)]);
    const { meta } = await fetchVerifiedTokenSnapshot({ symbol: "ZZNONE" });
    assert.equal(meta.ok, false);
  });
});

describe("ticker named without a dollar sign", () => {
  it("reads BONK and BTC from ordinary questions", async () => {
    const { resolveLiveTokenQuery } = await import("./liveTokenIntel");
    assert.deepEqual(await resolveLiveTokenQuery("What is the current price of BONK, and what is its mint address?"), { symbol: "BONK" });
    assert.deepEqual(await resolveLiveTokenQuery("price of bonk"), { symbol: "BONK" });
    assert.deepEqual(await resolveLiveTokenQuery("Is BTC up today?", "SomeFocusMint", "WIF"), { symbol: "BTC" });
  });
  it("does not mistake ordinary words for tickers", async () => {
    const { namedCanonicalTicker } = await import("./liveTokenIntel");
    assert.equal(namedCanonicalTicker("what is the risk for me"), null);
    assert.equal(namedCanonicalTicker("SHOULD I OPEN A TRADE SOON"), null);
    assert.equal(namedCanonicalTicker("what about the liquidity"), null);
  });
  it("does not treat SyNexus product or support questions as a SYN token lookup", async () => {
    const { mentionsSyn, needsLiveTokenFetch, resolveLiveTokenQuery } = await import("./liveTokenIntel");
    assert.equal(mentionsSyn("What if they say they are from SyNexus support?"), false);
    assert.equal(needsLiveTokenFetch("What if they say they are from SyNexus support?"), false);
    assert.equal(mentionsSyn("What is the price of SYN?"), true);
    assert.equal(mentionsSyn("price of the SYN token"), true);
    assert.deepEqual(await resolveLiveTokenQuery("What is the price of SYN?"), {
      symbol: "SYN",
    });
    assert.equal(
      (await resolveLiveTokenQuery("Scan 9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump")).mint,
      "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump",
    );
  });
});

describe("ticker impostors", () => {
  it("rejects a Solana copy of Canton and of BONK, and accepts the real BONK", () => {
    assert.equal(isTickerImpostor("CC", "9BZAnpKoFDupGcKTXL8ktgrgzbCV66ox5RfVV9kkpump"), true);
    assert.equal(isTickerImpostor("BONK", "9BZAnpKoFDupGcKTXL8ktgrgzbCV66ox5RfVV9kkpump"), true);
    assert.equal(isTickerImpostor("BONK", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"), false);
    assert.equal(isTickerImpostor("NOTLISTED", "9BZAnpKoFDupGcKTXL8ktgrgzbCV66ox5RfVV9kkpump"), false);
  });
});
