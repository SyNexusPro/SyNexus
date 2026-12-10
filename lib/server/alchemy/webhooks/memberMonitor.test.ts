import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { onMemberWalletConnect, onMemberWalletDisconnect } from "./memberMonitor.js";

describe("scalable member wallet monitor", () => {
  test("records Solana connects without requiring Alchemy Address Activity", async () => {
    const result = await onMemberWalletConnect({
      env: {},
      userId: "user-1",
      address: "So11111111111111111111111111111111111111112",
    });
    assert.equal(result.family, "solana");
    assert.equal(result.persisted, true);
    assert.equal(result.scalableSharedWebhooks, true);
    assert.equal(result.liveTrading, false);
    assert.match(result.note, /Solana|Helius|Alchemy/i);
  });

  test("EVM connect without webhook ids persists but reports blocker (no per-wallet webhook)", async () => {
    const result = await onMemberWalletConnect({
      env: { ALCHEMY_NOTIFY_AUTH_TOKEN: "token" },
      userId: "user-2",
      address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    });
    assert.equal(result.family, "evm");
    assert.equal(result.persisted, true);
    assert.equal(result.ok, false);
    assert.ok(result.errors.includes("no_configured_address_activity_webhook_ids"));
    assert.match(result.note, /shared/i);
  });

  test("EVM connect syncs onto each configured shared webhook id", async () => {
    const calls: string[] = [];
    const env = {
      ALCHEMY_NOTIFY_AUTH_TOKEN: "notify-token",
      ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET: "wh_eth",
      ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET: "wh_bnb",
      // Base is deferred — must NOT auto-register even if id present
      ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET: "wh_base_deferred",
    };
    const result = await onMemberWalletConnect({
      env,
      userId: "user-3",
      address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      fetchImpl: async (url, init) => {
        calls.push(`${init?.method}:${String(url)}`);
        return new Response("{}", { status: 200 });
      },
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.networksSynced.sort(), ["bnb-mainnet", "eth-mainnet"]);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((c) => c.startsWith("PATCH:")));
  });

  test("disconnect removes EVM address from shared webhooks", async () => {
    const env = {
      ALCHEMY_NOTIFY_AUTH_TOKEN: "notify-token",
      ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET: "wh_eth",
    };
    const result = await onMemberWalletDisconnect({
      env,
      userId: "user-4",
      address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    assert.equal(result.action, "disconnect");
    assert.deepEqual(result.networksSynced, ["eth-mainnet"]);
  });
});
