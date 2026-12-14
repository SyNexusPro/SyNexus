import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_ARKHAM_API_URL,
  arkhamApiBase,
  arkhamConfigured,
  fetchArkhamAddressBrief,
  fetchArkhamSearchBrief,
} from "./arkham.js";
import { resetHttpUtilCache } from "./httpUtil.js";

describe("arkham", () => {
  it("reports not configured without a key", async () => {
    resetHttpUtilCache();
    assert.equal(arkhamConfigured({}), false);
    const brief = await fetchArkhamSearchBrief("binance", {});
    assert.equal(brief.freshness, "NOT_CONFIGURED");
    assert.match(brief.summary, /NOT_CONFIGURED/);
    assert.equal(brief.liveTrading, false);
  });

  it("accepts only https arkham hosts", () => {
    assert.equal(arkhamApiBase({}), DEFAULT_ARKHAM_API_URL);
    assert.equal(arkhamApiBase({ ARKHAM_API_URL: "https://api.arkm.com/" }), "https://api.arkm.com");
    assert.equal(arkhamApiBase({ ARKHAM_API_URL: "http://evil.example" }), DEFAULT_ARKHAM_API_URL);
    assert.equal(arkhamApiBase({ ARKHAM_API_URL: "https://evil.example" }), DEFAULT_ARKHAM_API_URL);
  });

  it("parses address intelligence fail-soft", async () => {
    resetHttpUtilCache();
    const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      assert.equal(headers["API-Key"], "arkham_test_key_value");
      assert.match(String(input), /\/intelligence\/address\//);
      return new Response(
        JSON.stringify({
          address: "0x28C6c06298d514Db089934071355E5743bf21d60",
          arkhamEntity: { id: "binance", name: "Binance", type: "cex" },
          arkhamLabel: { name: "Hot Wallet" },
          chain: "ethereum",
          contract: false,
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const brief = await fetchArkhamAddressBrief(
      "0x28C6c06298d514Db089934071355E5743bf21d60",
      { ARKHAM_API_KEY: "arkham_test_key_value" },
      fetchImpl,
      "ethereum",
    );
    assert.equal(brief.ok, true);
    assert.equal(brief.freshness, "LIVE");
    assert.match(brief.summary, /Binance/);
    assert.equal(brief.liveTrading, false);
  });

  it("marks 401/403 as RESTRICTED", async () => {
    resetHttpUtilCache();
    const fetchImpl = (async () => new Response("{}", { status: 403 })) as typeof fetch;
    const brief = await fetchArkhamSearchBrief("binance", { ARKHAM_API_KEY: "arkham_test_key_value" }, fetchImpl);
    assert.equal(brief.freshness, "RESTRICTED");
    assert.equal(brief.ok, false);
  });
});
