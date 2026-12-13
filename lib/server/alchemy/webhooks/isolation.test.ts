import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { receiveAlchemyAddressActivityWebhook } from "./receive.js";
import { resetAlchemyWebhookMemoryStore } from "./store.js";
import { resetAlchemyWebhookRateLimits } from "./rateLimit.js";
import { onMemberWalletConnect } from "./memberMonitor.js";
import crypto from "node:crypto";

const KEY = "phase1-isolation-signing-key";

function sign(body: string): string {
  return crypto.createHmac("sha256", KEY).update(body, "utf8").digest("hex");
}

describe("webhook auth + multi-user isolation", () => {
  test("rejects unsigned/forged webhook deliveries", async () => {
    resetAlchemyWebhookRateLimits();
    resetAlchemyWebhookMemoryStore();
    const rawBody = JSON.stringify({
      webhookId: "wh_shared_eth",
      event: {
        network: "ETH_MAINNET",
        activity: [{ uniqueId: "u1", hash: "0x1", category: "external", fromAddress: "0x1", toAddress: "0x2" }],
      },
    });
    const bad = await receiveAlchemyAddressActivityWebhook({
      env: { ALCHEMY_WEBHOOK_SIGNING_KEY: KEY },
      method: "POST",
      headers: { "x-alchemy-signature": "ff".repeat(32) },
      rawBody,
    });
    assert.equal(bad.status, 401);

    const ok = await receiveAlchemyAddressActivityWebhook({
      env: { ALCHEMY_WEBHOOK_SIGNING_KEY: KEY },
      method: "POST",
      headers: { "x-alchemy-signature": sign(rawBody) },
      rawBody,
    });
    assert.equal(ok.status, 200);
  });

  test("supports network-specific signing keys", async () => {
    resetAlchemyWebhookRateLimits();
    resetAlchemyWebhookMemoryStore();
    const rawBody = JSON.stringify({
      webhookId: "wh_base",
      event: {
        network: "BASE_MAINNET",
        activity: [{ uniqueId: "base-1", hash: "0xb", category: "external", fromAddress: "0x1", toAddress: "0x2" }],
      },
    });
    const networkKey = "base-only-signing-key";
    const sig = crypto.createHmac("sha256", networkKey).update(rawBody, "utf8").digest("hex");
    const ok = await receiveAlchemyAddressActivityWebhook({
      env: {
        ALCHEMY_WEBHOOK_SIGNING_KEY: "wrong-shared-key",
        ALCHEMY_WEBHOOK_SIGNING_KEY_BASE_MAINNET: networkKey,
      },
      method: "POST",
      headers: { "x-alchemy-signature": sig },
      rawBody,
    });
    assert.equal(ok.status, 200);
  });

  test("member connect tags customer_key for isolation on shared webhooks", async () => {
    const env = {
      ALCHEMY_NOTIFY_AUTH_TOKEN: "notify",
      ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET: "wh_eth_shared",
    };
    const a = await onMemberWalletConnect({
      env,
      userId: "user-A",
      address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    const b = await onMemberWalletConnect({
      env,
      userId: "user-B",
      address: "0x0000000000000000000000000000000000000001",
      fetchImpl: async () => new Response("{}", { status: 200 }),
    });
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(a.userId, "user-A");
    assert.equal(b.userId, "user-B");
    assert.notEqual(a.address.toLowerCase(), b.address.toLowerCase());
    assert.equal(a.scalableSharedWebhooks, true);
  });
});
