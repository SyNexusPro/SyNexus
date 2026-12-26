import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { coordinateResearch, coordinateResearchDetailed } from "./researchAgents.js";

describe("researchAgents", () => {
  it("keeps missing specialists labeled UNAVAILABLE instead of guessing", async () => {
    const brief = await coordinateResearch({ question: "is this token safe", market: "", security: "", history: "" });
    assert.match(brief, /UNAVAILABLE/);
    assert.match(brief, /Market/);
    assert.match(brief, /Security/);
    assert.match(brief, /History/);
    assert.match(brief, /cannot trade/);
  });

  it("uses live security tooling when a mint is present", async () => {
    const mint = "So11111111111111111111111111111111111111112";
    const fetchImpl: typeof fetch = async (input) => {
      const url = String(input);
      if (url.includes("gopluslabs")) {
        return new Response(JSON.stringify({ code: 1, result: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("dexscreener")) {
        return new Response(
          JSON.stringify({
            pairs: [
              {
                chainId: "solana",
                dexId: "raydium",
                priceUsd: "100",
                liquidity: { usd: 1_000_000 },
                volume: { h24: 50_000 },
                priceChange: { h24: 1.2 },
                baseToken: { address: mint, symbol: "SOL", name: "Wrapped SOL" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (url.includes("coingecko")) {
        return new Response(JSON.stringify({}), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response("no", { status: 404 });
    };
    const result = await coordinateResearchDetailed(
      { question: `screen ${mint}`, market: "", security: "", history: "" },
      { fetchImpl },
    );
    assert.equal(result.mint, mint);
    assert.equal(result.marketFreshness, "LIVE");
    assert.equal(result.securityFreshness, "LIVE");
    assert.match(result.brief, /\[LIVE\]/);
    assert.match(result.brief, /GoPlus|SynScan|Security specialist/);
  });

  it("preserves supplied history with SUPPLIED freshness", async () => {
    const result = await coordinateResearchDetailed({
      question: "what did we learn",
      market: "",
      security: "",
      history: "prior note: avoided a freeze-authority mint",
    });
    assert.equal(result.historyFreshness, "SUPPLIED");
    assert.match(result.brief, /SUPPLIED/);
  });
});
