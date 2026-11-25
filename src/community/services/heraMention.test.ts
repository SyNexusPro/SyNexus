import assert from "node:assert/strict";
import test from "node:test";
import { mentionsHera, stripHeraMention } from "./heraMention.js";

test("@Hera mention detection is case-insensitive and word-bound", () => {
  assert.equal(mentionsHera("Hey @Hera check this mint"), true);
  assert.equal(mentionsHera("@hera fact-check please"), true);
  assert.equal(mentionsHera("HeraShield is unrelated text"), false);
  assert.equal(mentionsHera("email hera@example.com"), false);
});

test("stripHeraMention leaves the real question", () => {
  assert.equal(stripHeraMention("@Hera is this a rug?"), "is this a rug?");
  assert.equal(stripHeraMention("Please @Hera review liquidity"), "Please review liquidity");
});
