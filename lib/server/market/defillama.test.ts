import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_DEFILLAMA_API_URL, defillamaApiBase } from "./defillama.js";

describe("defillamaApiBase", () => {
  it("defaults to the official public host", () => {
    assert.equal(defillamaApiBase({}), DEFAULT_DEFILLAMA_API_URL);
  });

  it("uses DEFILLAMA_API_URL when https", () => {
    assert.equal(defillamaApiBase({ DEFILLAMA_API_URL: "https://api.llama.fi/" }), "https://api.llama.fi");
  });

  it("corrects the common api.llama.file typo", () => {
    assert.equal(defillamaApiBase({ DEFILLAMA_API_URL: "https://api.llama.file" }), "https://api.llama.fi");
  });

  it("rejects non-https overrides", () => {
    assert.equal(defillamaApiBase({ DEFILLAMA_API_URL: "http://evil.example" }), DEFAULT_DEFILLAMA_API_URL);
  });
});
