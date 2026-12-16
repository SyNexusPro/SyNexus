import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { voiceLookupForTranscript } from "../../src/lib/hera/voiceLookup";

describe("voiceLookupForTranscript", () => {
  it("leaves an ordinary question on the conversation", () => {
    assert.equal(voiceLookupForTranscript("hey, how was your morning"), null);
    assert.equal(voiceLookupForTranscript("explain how a limit order works"), null);
  });

  it("uses a tool only when the question needs one", () => {
    assert.equal(voiceLookupForTranscript("what is the price of SOL")?.tool, "research");
    assert.equal(voiceLookupForTranscript("is BONK safe to hold")?.tool, "research");
    assert.equal(voiceLookupForTranscript("what are the latest crypto headlines")?.tool, "research");
    assert.equal(voiceLookupForTranscript("what did you tell me last time we talked")?.tool, "memory_search");
    assert.equal(voiceLookupForTranscript("any Alexus paper lessons")?.tool, "alexus_learning");
    assert.equal(voiceLookupForTranscript("what did you learn from that youtube crypto video")?.tool, "memory_search");
    assert.equal(voiceLookupForTranscript("what's going on with solana")?.tool, "research");
    assert.equal(voiceLookupForTranscript("what is the liquidity of BONK")?.tool, "research");
    assert.equal(voiceLookupForTranscript("investigate the SyNexus branch and configured integrations")?.tool, "research");
    assert.equal(voiceLookupForTranscript("what should I know about missing integrations")?.tool, "research");
    const mint = "So11111111111111111111111111111111111111112";
    assert.equal(voiceLookupForTranscript(`compare the jupiter route for ${mint}`)?.tool, "route_compare");
    assert.equal(voiceLookupForTranscript("what is the gateway status")?.tool, "gateway_status");
    assert.equal(voiceLookupForTranscript("is live trading locked")?.tool, "gateway_status");
    assert.equal(voiceLookupForTranscript("what is 47 multiplied by 8")?.tool, "research");
    assert.equal(voiceLookupForTranscript("check sentinel status")?.tool, "sentinel_status");
    assert.equal(voiceLookupForTranscript("how is aegis doing")?.tool, "sentinel_status");
    assert.equal(voiceLookupForTranscript("what is the BTC funding rate")?.tool, "coinalyze_derivatives");
    assert.equal(voiceLookupForTranscript("santiment daily active addresses for solana")?.tool, "santiment_onchain");
    assert.equal(voiceLookupForTranscript("arkham label for binance")?.tool, "arkham_intel");
    assert.equal(
      voiceLookupForTranscript("arkham entity for 0x28C6c06298d514Db089934071355E5743bf21d60")?.tool,
      "arkham_intel",
    );
  });
});