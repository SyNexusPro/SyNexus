import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_SANTIMENT_API_URL,
  fetchSantimentMetricBrief,
  resolveSantimentSlug,
  santimentApiUrl,
  santimentConfigured,
} from "./santiment.js";
import { resetHttpUtilCache } from "./httpUtil.js";

describe("santiment", () => {
  it("reports not configured without a key", async () => {
    resetHttpUtilCache();
    assert.equal(santimentConfigured({}), false);
    const brief = await fetchSantimentMetricBrief({ asset: "BTC" }, {});
    assert.equal(brief.freshness, "NOT_CONFIGURED");
    assert.match(brief.summary, /NOT_CONFIGURED/);
    assert.equal(brief.liveTrading, false);
  });

  it("resolves slugs and https bases", () => {
    assert.equal(resolveSantimentSlug("SOL"), "solana");
    assert.equal(resolveSantimentSlug("ethereum"), "ethereum");
    assert.equal(santimentApiUrl({}), DEFAULT_SANTIMENT_API_URL);
    assert.equal(santimentApiUrl({ SANTIMENT_API_URL: "http://evil.example" }), DEFAULT_SANTIMENT_API_URL);
  });

  it("parses timeseriesDataJson fail-soft and prefers X-Api-Key", async () => {
    resetHttpUtilCache();
    const headersSeen: string[] = [];
    const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const h = new Headers(init?.headers);
      if (h.get("X-Api-Key")) headersSeen.push("X-Api-Key");
      if (h.get("Authorization")) headersSeen.push("Authorization");
      return new Response(
        JSON.stringify({
          data: {
            getMetric: {
              timeseriesDataJson: JSON.stringify([
                { datetime: "2026-12-12T00:00:00Z", value: 900_000 },
                { datetime: "2026-12-13T00:00:00Z", value: 910_000 },
              ]),
            },
          },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const brief = await fetchSantimentMetricBrief(
      { asset: "BTC", metric: "daily_active_addresses" },
      { SANTIMENT_API_KEY: "santiment_test_key_value" },
      fetchImpl,
    );
    assert.equal(brief.ok, true);
    assert.equal(brief.freshness, "LIVE");
    assert.equal(brief.latest, 910_000);
    assert.match(brief.summary, /bitcoin/);
    assert.equal(brief.liveTrading, false);
    assert.equal(headersSeen[0], "X-Api-Key");
  });
});
