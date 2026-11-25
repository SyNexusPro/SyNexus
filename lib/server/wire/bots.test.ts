import assert from "node:assert/strict";
import test from "node:test";
import { OLYMPUS_NEWS_DIVISION, WIRE_BOTS, wireBotBySlug } from "./bots.js";

test("The Wire desk keeps exactly five dedicated bots", () => {
  assert.equal(OLYMPUS_NEWS_DIVISION, "Olympus News Division");
  assert.equal(WIRE_BOTS.length, 5);
  const slugs = WIRE_BOTS.map((bot) => bot.slug).sort();
  assert.deepEqual(slugs, [
    "chain-wire",
    "globe-wire",
    "macro-wire",
    "pulse-wire",
    "shield-wire",
  ]);
});

test("Wire bots are publishers only — none are named Hera", () => {
  for (const bot of WIRE_BOTS) {
    assert.notEqual(bot.displayName.toLowerCase(), "hera");
    assert.ok(!bot.handle.toLowerCase().includes("hera"));
    assert.ok(bot.olympusRoleId.startsWith("wire:"));
    assert.ok(wireBotBySlug(bot.slug));
  }
});
