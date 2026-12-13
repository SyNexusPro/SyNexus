import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PYTH_API_URL,
  pythApiBase,
  pythConfigured,
  resolvePythSymbol,
} from "./pyth.js";

describe("pyth helpers", () => {
  it("defaults the DouroLabs host", () => {
    assert.equal(pythApiBase({}), DEFAULT_PYTH_API_URL);
  });

  it("requires a bearer key", () => {
    assert.equal(pythConfigured({}), false);
    assert.equal(pythConfigured({ PYTH_API_KEY: "pyth_test_key_value" }), true);
  });

  it("maps major assets to Crypto.*/USD symbols", () => {
    assert.equal(resolvePythSymbol("sol").symbol, "Crypto.SOL/USD");
    assert.equal(resolvePythSymbol("bitcoin").symbol, "Crypto.BTC/USD");
    assert.equal(resolvePythSymbol("ETH/USD").symbol, "Crypto.ETH/USD");
  });
});
