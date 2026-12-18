import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  discoverNewTokens,
  HELIUS_DISABLED,
  heliusConfigured,
  heliusHttpEndpoint,
  heliusWsEndpoint,
  probeHelius,
  recentSignatures,
  redactHelius,
  probeShyft,
  shyftRpcEndpoint,
  solanaJsonRpc,
  trackWallet,
} from "./client.js";

const KEY = "fixture-helius-key";
const env = { HELIUS_API_KEY: KEY };
const OWNER = "So11111111111111111111111111111111111111112";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("helius client (disabled for now)", () => {
  test("is disabled and never builds a Helius url or websocket, even with a key", () => {
    assert.equal(HELIUS_DISABLED, true);
    assert.equal(heliusConfigured({}), false);
    assert.equal(heliusConfigured(env), false);
    assert.equal(heliusHttpEndpoint({}), null);
    assert.equal(heliusHttpEndpoint(env), null);
    assert.equal(heliusHttpEndpoint({ HELIUS_RPC_URL: "https://mainnet.helius-rpc.com/?api-key=x" }), null);
    assert.equal(heliusWsEndpoint(env), null);
    assert.equal(heliusWsEndpoint({ HELIUS_WS_URL: "wss://mainnet.helius-rpc.com/?api-key=x" }), null);
  });

  test("redacts the key from errors", () => {
    const leaked = `fetch failed https://mainnet.helius-rpc.com/?api-key=${KEY}`;
    const clean = redactHelius(leaked, env);
    assert.equal(clean.includes(KEY), false);
    assert.equal(clean.includes("api-key=redacted"), true);
  });

  test("the probe reports not_configured and never contacts Helius", async () => {
    const calls: string[] = [];
    const reading = await probeHelius(env, async (input) => {
      calls.push(String(input));
      return json({ result: 321 });
    });
    assert.deepEqual(reading, { configured: false, ok: false, slot: null, reason: "not_configured", source: "none" });
    assert.equal(JSON.stringify(reading).includes(KEY), false);
    assert.equal(calls.length, 0);
  });

  test("transaction monitoring keeps signatures only, served by the fallback chain", async () => {
    const hosts: string[] = [];
    const rows = await recentSignatures(env, OWNER, async (input) => {
      hosts.push(new URL(String(input)).hostname);
      return json({ result: [{ signature: "sig1", slot: 9, err: null, blockTime: 10 }, { signature: "", slot: 1 }] });
    });
    assert.deepEqual(rows, [{ signature: "sig1", slot: 9, failed: false, blockTime: 10 }]);
    assert.equal(hosts.includes("mainnet.helius-rpc.com"), false);
  });

  test("wallet tracking returns balances without account blobs and never contacts Helius", async () => {
    const hosts: string[] = [];
    const wallet = await trackWallet(env, OWNER, async (input, init) => {
      hosts.push(new URL(String(input)).hostname);
      const body = JSON.parse(String(init?.body));
      if (body.method === "getBalance") return json({ result: { value: 50 } });
      return json({
        result: {
          value: [{
            account: {
              data: { parsed: { info: { mint: OWNER, tokenAmount: { amount: "5", decimals: 6 } } } },
            },
          }],
        },
      });
    });
    assert.equal(wallet.ok, true);
    assert.equal(wallet.lamports, 50);
    assert.equal(wallet.tokens.length, 2);
    assert.equal(JSON.stringify(wallet).includes("account"), false);
    assert.equal(hosts.includes("mainnet.helius-rpc.com"), false);
  });

  test("Solana reads fall back to Flux without any Helius request", async () => {
    const hosts: string[] = [];
    const result = await solanaJsonRpc(
      { ...env, FLUX_RPC_URL: "https://eu.fluxrpc.com?key=fixture-flux-key" },
      "getSlot",
      [],
      async (input) => {
        const host = new URL(String(input)).hostname;
        hosts.push(host);
        if (host === "eu.fluxrpc.com") return json({ result: 444 });
        return json({ error: { message: "unexpected" } }, 500);
      },
    );
    assert.equal(result, 444);
    assert.deepEqual(hosts, ["eu.fluxrpc.com"]);
    assert.equal(JSON.stringify(result).includes(KEY), false);
  });

  test("Shyft is the first Solana fallback when keyed, never Helius, and its key is redacted", async () => {
    const SHYFT_KEY = "fixture-shyft-key-9876";
    const shyftEnv = { HELIUS_API_KEY: KEY, SHYFT_API_KEY: SHYFT_KEY, FLUX_RPC_URL: "https://eu.fluxrpc.com?key=fixture-flux-key" };
    assert.equal(shyftRpcEndpoint(shyftEnv), `https://rpc.shyft.to?api_key=${SHYFT_KEY}`);
    assert.equal(shyftRpcEndpoint({}), null);
    assert.equal(shyftRpcEndpoint({ SHYFT_API_KEY: "short" }), null);
    assert.equal(shyftRpcEndpoint({ SHYFT_RPC_URL: "https://example.com/rpc", SHYFT_API_KEY: "" }), null);

    const hosts: string[] = [];
    await assert.rejects(
      solanaJsonRpc(shyftEnv, "getSlot", [], async (input) => {
        hosts.push(new URL(String(input)).hostname);
        return json({ error: { message: `upstream rejected api_key=${SHYFT_KEY}` } }, 500);
      }),
      (err: Error) => {
        assert.equal(err.message.includes(SHYFT_KEY), false);
        return true;
      },
    );
    assert.equal(hosts[0], "rpc.shyft.to");
    assert.equal(hosts.includes("mainnet.helius-rpc.com"), false);
    assert.equal(redactHelius(`api_key=${SHYFT_KEY}`, shyftEnv).includes(SHYFT_KEY), false);
  });

  test("Shyft probe reports ready on a slot and never leaks the key on failure", async () => {
    const SHYFT_KEY = "fixture-shyft-key-9876";
    const ok = await probeShyft({ SHYFT_API_KEY: SHYFT_KEY }, async () => json({ result: 777 }));
    assert.deepEqual(ok, { configured: true, ok: true, slot: 777, reason: "ready" });

    const bad = await probeShyft({ SHYFT_API_KEY: SHYFT_KEY }, async () => json({ error: { message: `bad ${SHYFT_KEY}` } }, 500));
    assert.deepEqual(bad, { configured: true, ok: false, slot: null, reason: "unreachable" });
    assert.equal(JSON.stringify(bad).includes(SHYFT_KEY), false);

    const none = await probeShyft({}, async () => json({ result: 1 }));
    assert.deepEqual(none, { configured: false, ok: false, slot: null, reason: "not_configured" });
  });

  test("new-token discovery returns nothing and makes no Helius call while disabled", async () => {
    let calls = 0;
    const found = await discoverNewTokens(env, 4, async () => {
      calls += 1;
      return json({ result: { items: [{ id: OWNER, content: { metadata: { symbol: "SOL", name: "Wrapped SOL" } } }] } });
    });
    assert.deepEqual(found, []);
    assert.equal(calls, 0);
  });
});
