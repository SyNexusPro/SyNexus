import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fetchNansenTokenBrief } from "./nansen.ts";

describe("nansen token information", () => {
  it("sends the required 24h timeframe and does not call trading endpoints", async () => {
    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
      calls.push({ url, body });
      return new Response(JSON.stringify({ data: { name: "USD Coin", symbol: "USDC" } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const brief = await fetchNansenTokenBrief(
      "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      { NANSEN_API_KEY: "test-key-value", NANSEN_API_URL: "https://api.nansen.ai" },
      fetchImpl,
    );
    assert.equal(brief.ok, true);
    assert.equal(brief.freshness, "LIVE");
    assert.equal(brief.liveTrading, false);
    assert.equal(calls.length, 1);
    assert.match(calls[0].url, /\/api\/v1\/tgm\/token-information$/);
    assert.equal(calls[0].body.timeframe, "24h");
    assert.equal(calls[0].body.chain, "solana");
    assert.equal(calls[0].url.includes("/trade/"), false);
  });
});
