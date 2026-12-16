import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_COINALYZE_API_URL,
  coinalyzeApiBase,
  coinalyzeConfigured,
  fetchCoinalyzeMajorsBrief,
} from "./coinalyze.js";
import { resetHttpUtilCache } from "./httpUtil.js";

describe("coinalyze", () => {
  it("reports not configured without a key", async () => {
    resetHttpUtilCache();
    assert.equal(coinalyzeConfigured({}), false);
    const brief = await fetchCoinalyzeMajorsBrief({});
    assert.equal(brief.freshness, "NOT_CONFIGURED");
    assert.match(brief.summary, /NOT_CONFIGURED/);
    assert.equal(brief.liveTrading, false);
  });

  it("accepts only https bases", () => {
    assert.equal(coinalyzeApiBase({}), DEFAULT_COINALYZE_API_URL);
    assert.equal(
      coinalyzeApiBase({ COINALYZE_API_URL: "https://api.coinalyze.net/v1/" }),
      "https://api.coinalyze.net/v1",
    );
    assert.equal(coinalyzeApiBase({ COINALYZE_API_URL: "http://evil.example" }), DEFAULT_COINALYZE_API_URL);
  });

  it("parses funding and open interest fail-soft", async () => {
    resetHttpUtilCache();
    const fetchImpl = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/funding-rate")) {
        return new Response(
          JSON.stringify([
            { symbol: "BTCUSDT_PERP.A", value: 0.00012 },
            { symbol: "ETHUSDT_PERP.A", value: -0.00005 },
            { symbol: "SOLUSDT_PERP.A", value: 0.0002 },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("convert_to_usd=true")) {
        return new Response(
          JSON.stringify([
            { symbol: "BTCUSDT_PERP.A", value: 1_000_000_000 },
            { symbol: "ETHUSDT_PERP.A", value: 500_000_000 },
            { symbol: "SOLUSDT_PERP.A", value: 200_000_000 },
          ]),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify([
          { symbol: "BTCUSDT_PERP.A", value: 100 },
          { symbol: "ETHUSDT_PERP.A", value: 50 },
          { symbol: "SOLUSDT_PERP.A", value: 20 },
        ]),
        { status: 200 },
      );
    }) as typeof fetch;

    const brief = await fetchCoinalyzeMajorsBrief(
      { COINALYZE_API_KEY: "test_coinalyze_key" },
      fetchImpl,
    );
    assert.equal(brief.ok, true);
    assert.equal(brief.freshness, "LIVE");
    assert.match(brief.summary, /BTC/);
    assert.match(brief.summary, /funding=/);
    assert.equal(brief.liveTrading, false);
  });
});
