import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fetchRugcheckSummary, pingRugcheck } from "./rugcheck.js";

describe("rugcheck client", () => {
  it("labels empty mint unavailable without inventing scores", async () => {
    const out = await fetchRugcheckSummary("");
    assert.equal(out.ok, false);
    assert.equal(out.freshness, "UNAVAILABLE");
    assert.equal(out.score, null);
    assert.equal(out.liveTrading, false);
  });

  it("parses a summary payload from fetchImpl", async () => {
    const fetchImpl: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          score: 1200,
          score_normalised: 0.2,
          rugged: false,
          risks: [{ name: "Mutable metadata", level: "warn", score: 100 }],
          tokenMeta: { symbol: "TEST" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    const out = await fetchRugcheckSummary("Mint111111111111111111111111111111111111111", {}, fetchImpl);
    assert.equal(out.ok, true);
    assert.equal(out.score, 1200);
    assert.match(out.summary, /Mutable metadata/);
    assert.equal(out.liveTrading, false);
  });

  it("ping maps pong", async () => {
    const fetchImpl: typeof fetch = async () => new Response(JSON.stringify({ message: "pong" }), { status: 200 });
    const ping = await pingRugcheck({}, fetchImpl);
    assert.equal(ping.ok, true);
  });

  it("labels rate limits unavailable without inventing scores", async () => {
    const fetchImpl: typeof fetch = async () => new Response("slow down", { status: 429 });
    const out = await fetchRugcheckSummary("MintRateLimit11111111111111111111111111111", {}, fetchImpl);
    assert.equal(out.ok, false);
    assert.equal(out.freshness, "UNAVAILABLE");
    assert.equal(out.score, null);
    assert.match(out.summary, /rate limited|HTTP 429|UNAVAILABLE/);
  });
});
