import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  decisionFromUtterance,
  investigateSyNexus,
  needsExternalResearch,
  needsSystemInvestigation,
} from "./systemAwareness.js";

describe("Hera system awareness", () => {
  it("recognizes a SyNexus investigation and an external research request", () => {
    assert.equal(needsSystemInvestigation("What branch is SyNexus on and which integrations are configured?"), true);
    assert.equal(needsExternalResearch("Research the history of the Solana blockchain"), true);
    assert.equal(needsExternalResearch("What is the price of BONK?"), false);
  });

  it("keeps an owner decision and refuses a credential", () => {
    assert.equal(decisionFromUtterance("Remember that live trading stays off."), "Remember that live trading stays off.");
    assert.equal(decisionFromUtterance("Remember that the password is hunter2 and keep it."), null);
  });

  it("investigates the running system without returning secret values", async () => {
    const text = await investigateSyNexus("Which branch is SyNexus on?", {
      ALEXIS_LIVE_TRADING_ENABLED: "false",
      TITAN_GATEWAY_LIVE_ENABLED: "false",
      VITE_TRADING_ENABLED: "false",
      OPENAI_API_KEY: "sk-secret-value-must-not-appear",
    });
    assert.match(text, /Branch /);
    assert.match(text, /Live trading disabled: yes/);
    assert.match(text, /SyNexus interior map/);
    assert.match(text, /owner approval/i);
    assert.doesNotMatch(text, /sk-secret-value-must-not-appear/);
  });

  it("recognizes full-product visibility asks", () => {
    assert.equal(needsSystemInvestigation("Show me everything inside SyNexus"), true);
    assert.equal(needsSystemInvestigation("What is the product map of the app?"), true);
  });
});
