import assert from "node:assert/strict";
import test from "node:test";
import { shouldHandleWalletReturn } from "./capacitorDeepLinks.ts";

test("accepts wallet return URLs on synexus hosts", () => {
  assert.equal(shouldHandleWalletReturn("https://www.synexus.pro/wallet"), true);
  assert.equal(shouldHandleWalletReturn("https://synexus.pro/trade?wc=1"), true);
  assert.equal(shouldHandleWalletReturn("synexus://wc?uri=wc%3A"), true);
  assert.equal(shouldHandleWalletReturn("wc:abc@2?relay-protocol=irn"), true);
});

test("rejects unrelated deep links", () => {
  assert.equal(shouldHandleWalletReturn("https://evil.example/wallet"), false);
  assert.equal(shouldHandleWalletReturn("https://www.synexus.pro/pulse"), false);
});
