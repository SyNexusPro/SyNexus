import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fetchGoPlusJson, goPlusConfigured, goPlusSign, resetGoPlusTokenCache, getGoPlusAccessToken, goPlusRequestHeaders } from "./goplusClient.js";

describe("GoPlus authenticated client", () => {
  it("signs app key, time, and secret with SHA-1", () => {
    assert.equal(
      goPlusSign("mBOMg20QW11BbtyH4Zh0", 1647847498, "V6aRfxlPJwN3ViJSIFSCdxPvneajuJsh"),
      "7293d385b9225b3c3f232b76ba97255d0e21063e",
    );
  });

  it("stays unconfigured without both key and secret", () => {
    assert.equal(goPlusConfigured({}), false);
    assert.equal(goPlusConfigured({ GOPLUS_API_KEY: "short" }), false);
  });

  it("requests an access token without exposing the secret in the result", async () => {
    resetGoPlusTokenCache();
    let posted = "";
    const token = await getGoPlusAccessToken(
      { GOPLUS_API_KEY: "app-key-value", GOPLUS_API_SECRET: "app-secret-value" },
      async (_url, init) => {
        posted = String(init?.body || "");
        return new Response(JSON.stringify({ code: 1, result: { access_token: "access-token-value", expires_in: 3600 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    );
    assert.equal(token, "access-token-value");
    assert.equal(posted.includes("app-secret-value"), false);
    assert.equal(posted.includes("app-key-value"), true);
    resetGoPlusTokenCache();
  });

  it("keeps a Bearer prefix that GoPlus already issued", async () => {
    resetGoPlusTokenCache();
    const auth = await goPlusRequestHeaders(
      { GOPLUS_API_KEY: "app-key-value", GOPLUS_API_SECRET: "app-secret-value" },
      async () =>
        new Response(JSON.stringify({ code: 1, result: { access_token: "Bearer issued-token-value", expires_in: 3600 } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    assert.equal(auth.authenticated, true);
    assert.equal(auth.headers.Authorization, "Bearer issued-token-value");
    resetGoPlusTokenCache();
  });

  it("retries a public GoPlus 4029 rate-limit body instead of treating it as a listing", async () => {
    resetGoPlusTokenCache();
    let calls = 0;
    const reading = await fetchGoPlusJson(
      "/solana/token_security?contract_addresses=mint",
      {},
      async () => {
        calls += 1;
        if (calls === 1) {
          return new Response(JSON.stringify({ code: 4029, message: "too many requests" }), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ code: 1, result: { mint: { holders: [] } } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    );
    assert.equal(calls, 2);
    assert.equal(reading.ok, true);
    resetGoPlusTokenCache();
  });
});
