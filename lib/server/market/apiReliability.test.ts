import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cacheGetStaleJson,
  cacheSetJson,
  dedupeInFlight,
  getProviderBreaker,
  resetHttpUtilCache,
} from "./httpUtil.js";
import { probeHelius } from "../helius/client.js";
import { fetchSantimentMetricBrief } from "./santiment.js";

describe("Phase 3 API reliability — deduplication, circuit breakers, stale marking, failover", () => {
  it("coalesces concurrent identical requests via dedupeInFlight", async () => {
    resetHttpUtilCache();
    let calls = 0;
    const work = async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 25));
      return { ok: true, seq: calls };
    };
    const [a, b, c] = await Promise.all([
      dedupeInFlight("k1", work),
      dedupeInFlight("k1", work),
      dedupeInFlight("k1", work),
    ]);
    assert.equal(calls, 1);
    assert.deepEqual(a, b);
    assert.deepEqual(b, c);
  });

  it("tracks circuit breaker open state and quota hits honestly", () => {
    resetHttpUtilCache();
    const b = getProviderBreaker("test-provider");
    assert.equal(b.state(), "CLOSED");
    b.recordQuotaOrRestricted(429, "rate_limited", 60_000);
    assert.equal(b.state(), "OPEN");
    assert.equal(b.isOpen(), true);
    assert.equal(b.snapshot().quotaHits, 1);
    assert.equal(b.snapshot().lastStatus, 429);
    b.recordSuccess(200);
    assert.equal(b.state(), "CLOSED");
  });

  it("reads previously cached real data as STALE with age instead of fabricating", () => {
    resetHttpUtilCache();
    cacheSetJson("stale-key", { ok: true, value: 42 });
    const hit = cacheGetStaleJson<{ ok: boolean; value: number }>("stale-key", 60_000);
    assert.ok(hit);
    assert.equal(hit.payload.value, 42);
    assert.ok(hit.ageMs >= 0);
  });

  it("fails fast on Santiment HTTP 429 without blocking and never invents metrics", async () => {
    resetHttpUtilCache();
    let calls = 0;
    const fetch429 = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: "Rate Limit Reached" }), { status: 429 });
    }) as typeof fetch;
    const t0 = Date.now();
    const brief = await fetchSantimentMetricBrief(
      { asset: "BTC", metric: "daily_active_addresses" },
      { SANTIMENT_API_KEY: "test_santiment_key" },
      fetch429,
    );
    const elapsed = Date.now() - t0;
    assert.equal(brief.ok, false);
    assert.equal(brief.freshness, "UNAVAILABLE");
    assert.equal(brief.latest, null);
    assert.equal(calls, 1, "must break immediately on 429 without hammering second auth header");
    assert.ok(elapsed < 5_000, `must fail fast without sleeping 90s (took ${elapsed}ms)`);
  });

  it("Helius is disabled: a keyed probe makes no Helius request and reports not_configured honestly", async () => {
    resetHttpUtilCache();
    const urls: string[] = [];
    const fetchSpy = (async (input: RequestInfo | URL) => {
      urls.push(String(input));
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: 399_000_000 }), { status: 200 });
    }) as typeof fetch;
    const probe = await probeHelius(
      { HELIUS_API_KEY: "test_helius_key", ALCHEMY_API_KEY: "test_alchemy_key_12345" },
      fetchSpy,
    );
    assert.equal(probe.configured, false);
    assert.equal(probe.ok, false);
    assert.equal(probe.reason, "not_configured");
    assert.equal(probe.source, "none");
    assert.equal(probe.slot, null);
    assert.equal(urls.some((u) => u.includes("helius-rpc.com")), false);
  });
});
