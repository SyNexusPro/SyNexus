import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planHeraResearch } from "./intelligenceRouter.js";

describe("planHeraResearch", () => {
  it("routes a token safety question to market evidence and memory", () => {
    const plan = planHeraResearch("Is BONK safe and what is the liquidity?");
    assert.equal(plan.market, true);
    assert.equal(plan.memory, true);
  });

  it("routes headlines to the news feed without requiring the owner to name a provider", () => {
    const plan = planHeraResearch("What are the latest crypto headlines?");
    assert.equal(plan.news, true);
  });

  it("routes sentinel questions to sentinel health", () => {
    assert.equal(planHeraResearch("check sentinel status").sentinels, true);
  });

  it("routes a SyNexus question to a system investigation", () => {
    assert.equal(planHeraResearch("Investigate the SyNexus codebase and current branch").system, true);
  });

  it("does not treat a bitcoin price question as a Solana token search", () => {
    assert.equal(planHeraResearch("What is the price of bitcoin?").market, false);
    assert.equal(planHeraResearch("What is the price of bitcoin?").venues, true);
  });
});
