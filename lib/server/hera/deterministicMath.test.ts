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
});
