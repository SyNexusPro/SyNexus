import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deterministicCalculation } from "./deterministicMath.ts";

describe("deterministic Hera calculation", () => {
  it("computes the circulating market value that the model previously missed", () => {
    const result = deterministicCalculation(
      "Circulating supply is 2710000 and the price is 0.25 dollars. What is circulating market value in dollars? Reply with the number.",
    );
    assert.equal(result?.value, "677500");
  });

  it("computes multiplication, division, and percentages", () => {
    assert.equal(deterministicCalculation("What is 47 multiplied by 8? Reply with the number only.")?.value, "376");
    assert.equal(deterministicCalculation("What is 376 divided by 8? Reply with the number only.")?.value, "47");
    assert.equal(deterministicCalculation("What is 12.5 percent of 200?")?.value, "25");
    assert.equal(deterministicCalculation("What is 20 plus 7?")?.value, "27");
  });

  it("does not invent a result for an ordinary question", () => {
    assert.equal(deterministicCalculation("How was your morning?"), null);
    assert.equal(deterministicCalculation("What is the price of SOL?"), null);
  });

  it("computes exposure headroom, trailing profit floor, stop trigger, and price-first market cap", () => {
    assert.equal(
      deterministicCalculation(
        "Under 50% hard max exposure, if a paper wallet holds $4800 and already has $960 in open paper positions, what is the maximum additional USD size Alexis may open?",
      )?.value,
      "1440",
    );
    assert.equal(
      deterministicCalculation(
        "A paper trailing rule retains 60% of peak net profit. If peak net profit reaches +40%, what net profit percentage floor is protected?",
      )?.value,
      "24",
    );
    assert.equal(
      deterministicCalculation(
        "A paper position opens at $200. With an 8% stop-loss trigger, at what exact USD price does the stop trigger?",
      )?.value,
      "184",
    );
    assert.equal(
      deterministicCalculation(
        "A token trades at $0.50 with a circulating supply of 40,000,000. What is its exact circulating market cap in USD?",
      )?.value,
      "20000000",
    );
  });
});
