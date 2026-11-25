import assert from "node:assert/strict";
import test from "node:test";
import { formatCount, formatPrice } from "./format.js";

test("formatPrice scales for large, mid, and fractional values", () => {
  assert.equal(formatPrice(12500), "$12,500");
  assert.equal(formatPrice(42.5), "$42.50");
  assert.match(formatPrice(0.00421), /^\$/);
});

test("formatCount uses compact suffixes", () => {
  assert.equal(formatCount(999), "999");
  assert.equal(formatCount(1500), "1.5K");
  assert.equal(formatCount(12_000), "12K");
  assert.equal(formatCount(2_500_000), "2.5M");
});
