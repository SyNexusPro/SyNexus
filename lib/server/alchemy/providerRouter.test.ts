import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { selectChainProvider, providerRoutingSnapshot } from "./providerRouter.js";
import { redactAlchemy, resetAlchemyClientState, getTokenBalances } from "./client.js";
import { buildAlchemyPortfolio } from "./portfolio.js";

describe("alchemy provider router + portfolio", () => {
  test("Helius disabled: Solana routes to Alchemy fallback even with a Helius key set", () => {
    const plan = selectChainProvider({
      network: "solana-mainnet",
      env: { HELIUS_API_KEY: "h".repeat(32), ALCHEMY_SOLANA_RPC_URL: "https://solana-mainnet.g.alchemy.com/v2/x" },
    });
    assert.equal(plan.primary, "alchemy");
    assert.equal(plan.secondary, null);
    assert.equal(plan.realtime, "none");
    assert.equal(plan.liveTrading, false);
  });

  test("routes EVM to Alchemy and excludes Optimism", () => {
    const eth = selectChainProvider({
      network: "eth-mainnet",
      env: { ALCHEMY_API_KEY: "a".repeat(24) },
    });
    assert.equal(eth.primary, "alchemy");
    assert.equal(eth.capabilities.tokenBalances, true);
    assert.equal(eth.realtime, "alchemy_address_activity");

    const op = selectChainProvider({ network: "optimism-mainnet", env: { ALCHEMY_API_KEY: "a".repeat(24) } });
    assert.equal(op.primary, "none");
    assert.match(op.reason, /Optimism/i);
  });

  test("portfolio refuses Solana through Alchemy path", async () => {
    const row = await buildAlchemyPortfolio({
      address: "So11111111111111111111111111111111111111112",
      network: "solana-mainnet",
      env: {},
    });
    assert.equal(row.ok, false);
    assert.match(row.note, /Helius/i);
    assert.equal(row.noncustodial, true);
  });

  test("redacts api keys and cache hits avoid second RPC (performance)", async () => {
    resetAlchemyClientState();
    const key = "super-secret-alchemy-key-xyz";
    assert.match(redactAlchemy(`https://eth-mainnet.g.alchemy.com/v2/${key}`, { ALCHEMY_API_KEY: key }), /redacted/);

    let calls = 0;
    const env = { ALCHEMY_API_KEY: key };
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: { tokenBalances: [{ contractAddress: "0x0000000000000000000000000000000000000001", tokenBalance: "0x1" }] },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };
    // eth_getBalance then alchemy_getTokenBalances
    await getTokenBalances(env, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "eth-mainnet", "erc20", fetchImpl);
    const firstCalls = calls;
    await getTokenBalances(env, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045", "eth-mainnet", "erc20", fetchImpl);
    assert.equal(calls, firstCalls, "second wallet read should be served from cache");
  });

  test("routing snapshot never includes secrets", () => {
    const snap = providerRoutingSnapshot({
      ALCHEMY_API_KEY: "secret-should-not-leak",
      HELIUS_API_KEY: "also-secret",
    });
    const raw = JSON.stringify(snap);
    assert.equal(raw.includes("secret-should-not-leak"), false);
    assert.equal(raw.includes("also-secret"), false);
    assert.equal(snap.liveTrading, false);
  });
});
