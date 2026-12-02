import assert from "node:assert/strict";
import test from "node:test";
import { readExternalWalletMeta, writeExternalWalletMeta } from "./connectionMeta.ts";

test("external wallet meta stores public address only", () => {
  const store = new Map<string, string>();
  const original = globalThis.localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  });

  try {
    writeExternalWalletMeta({
      address: "So11111111111111111111111111111111111111112",
      chain: "solana",
      connectedAt: 1_700_000_000_000,
      source: "reown-appkit",
    });
    const meta = readExternalWalletMeta();
    assert.ok(meta);
    assert.equal(meta!.address, "So11111111111111111111111111111111111111112");
    assert.equal(meta!.source, "reown-appkit");
    assert.equal(meta!.chain, "solana");
    const raw = store.get("synexus_external_wallet_meta_v1") ?? "";
    assert.doesNotMatch(raw, /private|seed|mnemonic|secret/i);

    writeExternalWalletMeta(null);
    assert.equal(readExternalWalletMeta(), null);
  } finally {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: original,
    });
  }
});
