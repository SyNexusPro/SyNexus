import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { assessEvmToken, screenFromGoPlusEvm } from "./evmBuyGate.js";

const CONTRACT = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";

describe("SyNScan EVM GoPlus screen", () => {
  test("never clears on missing GoPlus payload", () => {
    const screen = screenFromGoPlusEvm(CONTRACT, null, "t", "eth-mainnet");
    assert.equal(screen.allowed, false);
    assert.equal(screen.guarantee, false);
    assert.ok(screen.reasons.includes("screening_unavailable"));
  });

  test("blocks honeypot and never claims absolute safety on clear", () => {
    const blocked = screenFromGoPlusEvm(
      CONTRACT,
      { code: 1, result: { [CONTRACT.toLowerCase()]: { is_honeypot: "1" } } },
      "t",
      "eth-mainnet",
    );
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.reasons.includes("honeypot"));

    const clear = screenFromGoPlusEvm(
      CONTRACT,
      { code: 1, result: { [CONTRACT.toLowerCase()]: { is_honeypot: "0", buy_tax: "0", sell_tax: "0" } } },
      "t",
      "eth-mainnet",
    );
    assert.equal(clear.allowed, true);
    assert.equal(clear.guarantee, false);
    assert.match(clear.note, /does not guarantee/i);
  });

  test("excludes optimism and refuses metadata-as-safe semantics", async () => {
    const op = await assessEvmToken(CONTRACT, "eth-mainnet", async () => {
      throw new Error("should not matter");
    });
    assert.equal(op.alchemyMetadataNeverClears, true);
    assert.equal(op.guarantee, false);

    const excluded = await assessEvmToken(CONTRACT, "optimism-mainnet" as "eth-mainnet");
    assert.equal(excluded.allowed, false);
    assert.ok(excluded.reasons.includes("optimism_excluded") || excluded.reasons.includes("unsupported_network"));
  });
});
