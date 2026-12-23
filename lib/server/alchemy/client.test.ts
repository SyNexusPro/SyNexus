import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  alchemyConfigured,
  alchemyHttpEndpoint,
  assertNotOptimism,
  getTokenBalances,
  getTokenMetadata,
  isEvmAddress,
  multichainStatus,
  probeAlchemy,
  redactAlchemy,
  resetAlchemyClientState,
} from "./client.js";
import { ALCHEMY_NETWORKS, detectNetworkFromText } from "./networks.js";

const KEY = "fixture-alchemy-key-abcdefghijklmnopqrstuvwxyz";
const env = { ALCHEMY_API_KEY: KEY };
const WALLET = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

describe("alchemy client multi-network", () => {
  test("stays unconfigured without credentials", () => {
    resetAlchemyClientState();
    assert.equal(alchemyConfigured({}), false);
    assert.equal(alchemyHttpEndpoint({}, "eth-mainnet"), null);
  });

  test("registry excludes optimism and separates testnets", () => {
    assert.equal(ALCHEMY_NETWORKS.some((n) => /optimism/i.test(n.id)), false);
    assert.ok(ALCHEMY_NETWORKS.some((n) => n.lane === "testnet"));
    assert.throws(() => assertNotOptimism("optimism-mainnet"));
  });

  test("builds eth URL from key and prefers explicit RPC URL", () => {
    resetAlchemyClientState();
    assert.equal(alchemyHttpEndpoint(env, "eth-mainnet"), `https://eth-mainnet.g.alchemy.com/v2/${KEY}`);
    assert.equal(
      alchemyHttpEndpoint({ ...env, ALCHEMY_ETH_RPC_URL: "https://eth-mainnet.g.alchemy.com/v2/explicit" }, "eth-mainnet"),
      "https://eth-mainnet.g.alchemy.com/v2/explicit",
    );
  });

  test("solana requires explicit URL; multichain has no Helius primary while disabled", () => {
    resetAlchemyClientState();
    assert.equal(alchemyHttpEndpoint(env, "solana-mainnet"), null);
    assert.ok(
      alchemyHttpEndpoint({ ALCHEMY_SOLANA_RPC_URL: "https://solana-mainnet.g.alchemy.com/v2/x" }, "solana-mainnet"),
    );
    const multi = multichainStatus({
      ...env,
      ALCHEMY_SOLANA_RPC_URL: "https://solana-mainnet.g.alchemy.com/v2/x",
      ALCHEMY_POLYGON_RPC_URL: "https://polygon-mainnet.g.alchemy.com/v2/x",
    });
    assert.equal(multi.solanaPrimaryProvider, "none");
    assert.equal(multi.primaryNetwork, "solana");
    assert.equal(multi.optimism, "excluded");
    assert.equal(multi.configured["polygon-mainnet"], true);
  });

  test("detects networks from text including utxo and testnet", () => {
    assert.equal(detectNetworkFromText("check my bitcoin wallet"), "bitcoin-mainnet");
    assert.equal(detectNetworkFromText("BCH balance"), "bitcoin-cash-mainnet");
    assert.equal(detectNetworkFromText("base sepolia faucet"), "base-sepolia");
    assert.equal(detectNetworkFromText("arbitrum usdc"), "arbitrum-mainnet");
  });

  test("redacts api key material from errors", () => {
    const leaked = `fetch failed https://eth-mainnet.g.alchemy.com/v2/${KEY}`;
    const clean = redactAlchemy(leaked, env);
    assert.equal(clean.includes(KEY), false);
    assert.match(clean, /redacted/);
  });

  test("probe reports block number without leaking the key", async () => {
    resetAlchemyClientState();
    const probe = await probeAlchemy(env, "eth-mainnet", async () => json({ result: "0x10" }));
    assert.equal(probe.ok, true);
    assert.equal(probe.blockNumber, 16);
    assert.equal(probe.lane, "mainnet");
    assert.equal(JSON.stringify(probe).includes(KEY), false);
  });

  test("bitcoin cash stays disabled when pointed at bitcoin-mainnet or unset", () => {
    resetAlchemyClientState();
    assert.equal(
      alchemyHttpEndpoint(
        { ALCHEMY_BITCOIN_CASH_RPC_URL: "https://bitcoin-mainnet.g.alchemy.com/v2/x" },
        "bitcoin-cash-mainnet",
      ),
      null,
    );
    assert.equal(alchemyHttpEndpoint({ ALCHEMY_API_KEY: KEY }, "bitcoin-cash-mainnet"), null);
    assert.equal(
      alchemyHttpEndpoint(
        {
          ALCHEMY_BITCOIN_CASH_DISABLED: "false",
          ALCHEMY_BITCOIN_CASH_RPC_URL: "https://bitcoin-cash-mainnet.g.alchemy.com/v2/x",
        },
        "bitcoin-cash-mainnet",
      ),
      "https://bitcoin-cash-mainnet.g.alchemy.com/v2/x",
    );
  });

  test("bitcoin probe uses getblockcount", async () => {
    resetAlchemyClientState();
    const probe = await probeAlchemy(
      { ALCHEMY_BITCOIN_RPC_URL: "https://bitcoin-mainnet.g.alchemy.com/v2/x" },
      "bitcoin-mainnet",
      async (_url, init) => {
        const body = JSON.parse(String(init?.body));
        assert.equal(body.method, "getblockcount");
        return json({ result: 800000 });
      },
    );
    assert.equal(probe.ok, true);
    assert.equal(probe.blockNumber, 800000);
    assert.equal(probe.family, "utxo");
  });

  test("getTokenBalances + metadata cache", async () => {
    resetAlchemyClientState();
    assert.equal(isEvmAddress(WALLET), true);
    const wallet = await getTokenBalances(env, WALLET, "polygon-mainnet", "erc20", async (_url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.method === "eth_getBalance") return json({ result: "0x1" });
      return json({
        result: { address: WALLET, tokenBalances: [{ contractAddress: USDC, tokenBalance: "0x0", error: null }] },
      });
    });
    assert.equal(wallet.ok, true);
    assert.equal(wallet.network, "polygon-mainnet");

    let calls = 0;
    const fetchImpl: typeof fetch = async () => {
      calls += 1;
      return json({ result: { name: "USD Coin", symbol: "USDC", decimals: 6, logo: null } });
    };
    await getTokenMetadata(env, USDC, "eth-mainnet", fetchImpl);
    await getTokenMetadata(env, USDC, "eth-mainnet", fetchImpl);
    assert.equal(calls, 1);
  });
});
