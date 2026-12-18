import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fetchNansenSolanaScreenerBrief, fetchNansenTokenBrief, NANSEN_DISABLED, nansenConfigured } from "./nansen.ts";

const KEY = "test-key-value-123456";
const WSOL_MINT = "So11111111111111111111111111111111111111112";

describe("nansen (disabled for now)", () => {
  it("is disabled and not configured even with a key present", () => {
    assert.equal(NANSEN_DISABLED, true);
    assert.equal(nansenConfigured({ NANSEN_API_KEY: KEY, NANSEN_API_URL: "https://api.nansen.ai" }), false);
  });

  it("sends no request for the screener and reports NOT_CONFIGURED honestly", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    };
    const brief = await fetchNansenSolanaScreenerBrief({ NANSEN_API_KEY: KEY }, fetchImpl);
    assert.equal(calls, 0);
    assert.equal(brief.ok, false);
    assert.equal(brief.freshness, "NOT_CONFIGURED");
    assert.equal(brief.liveTrading, false);
    assert.equal(JSON.stringify(brief).includes(KEY), false);
  });

  it("sends no request for token information and does not invent holders or flows", async () => {
    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response("{}", { status: 200 });
    };
    const brief = await fetchNansenTokenBrief(WSOL_MINT, { NANSEN_API_KEY: KEY }, fetchImpl);
    assert.equal(calls, 0);
    assert.equal(brief.freshness, "NOT_CONFIGURED");
    assert.equal(brief.liveTrading, false);
  });
});
