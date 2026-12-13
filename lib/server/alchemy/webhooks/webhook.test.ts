import assert from "node:assert/strict";
import crypto from "node:crypto";
import { describe, test } from "node:test";
import { alchemyWebhookHttpsUrl } from "./config.js";
import { parseAlchemyAddressActivity } from "./parse.js";
import { receiveAlchemyAddressActivityWebhook } from "./receive.js";
import { resetAlchemyWebhookRateLimits } from "./rateLimit.js";
import { isValidAlchemyWebhookSignature } from "./signature.js";
import { resetAlchemyWebhookMemoryStore } from "./store.js";

const SIGNING_KEY = "test-alchemy-signing-key-please-rotate";

function sign(body: string, key = SIGNING_KEY): string {
  return crypto.createHmac("sha256", key).update(body, "utf8").digest("hex");
}

describe("alchemy address activity webhooks", () => {
  test("publishes the canonical HTTPS webhook URL", () => {
    assert.equal(
      alchemyWebhookHttpsUrl({ SYNEXUS_PUBLIC_ORIGIN: "https://www.synexus.pro" }),
      "https://www.synexus.pro/api/alchemy/webhook",
    );
  });

  test("validates HMAC signatures on the raw body", () => {
    const body = JSON.stringify({ webhookId: "wh_test", event: { activity: [] } });
    assert.equal(isValidAlchemyWebhookSignature(body, sign(body), SIGNING_KEY), true);
    assert.equal(isValidAlchemyWebhookSignature(body, "deadbeef", SIGNING_KEY), false);
  });

  test("parses activity arrays and dedupe keys", () => {
    const rows = parseAlchemyAddressActivity({
      webhookId: "wh_1",
      event: {
        network: "ETH_MAINNET",
        activity: [
          {
            uniqueId: "0xabc:external",
            hash: "0xabc",
            category: "external",
            fromAddress: "0x1111111111111111111111111111111111111111",
            toAddress: "0x2222222222222222222222222222222222222222",
            asset: "ETH",
            value: 0.1,
            blockNum: "0x10",
          },
        ],
      },
    });
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.eventId, "alchemy:wh_1:0xabc:external");
    assert.equal(rows[0]?.asset, "ETH");
  });

  test("receive path rejects bad signatures and accepts valid ones with dedupe", async () => {
    resetAlchemyWebhookRateLimits();
    resetAlchemyWebhookMemoryStore();
    const payload = {
      webhookId: "wh_1",
      event: {
        network: "ETH_MAINNET",
        activity: [
          {
            uniqueId: "0xdedupe:external",
            hash: "0xdedupe",
            category: "external",
            fromAddress: "0x1111111111111111111111111111111111111111",
            toAddress: "0x2222222222222222222222222222222222222222",
            asset: "ETH",
            value: 1,
            blockNum: "0x11",
          },
        ],
      },
    };
    const rawBody = JSON.stringify(payload);
    const env = { ALCHEMY_WEBHOOK_SIGNING_KEY: SIGNING_KEY };

    const bad = await receiveAlchemyAddressActivityWebhook({
      env,
      method: "POST",
      headers: { "x-alchemy-signature": "00".repeat(32) },
      rawBody,
    });
    assert.equal(bad.status, 401);

    const ok = await receiveAlchemyAddressActivityWebhook({
      env,
      method: "POST",
      headers: { "x-alchemy-signature": sign(rawBody) },
      rawBody,
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.inserted, 1);

    const again = await receiveAlchemyAddressActivityWebhook({
      env,
      method: "POST",
      headers: { "x-alchemy-signature": sign(rawBody) },
      rawBody,
    });
    assert.equal(again.status, 200);
    assert.equal(again.body.duplicates, 1);
  });
});
