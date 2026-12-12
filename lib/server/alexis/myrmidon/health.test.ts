import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildMyrmidonHealthSnapshot } from "./health.js";

describe("myrmidon health", () => {
  it("tracks all 100 specialists as measurable with maySubmitOrders false", () => {
    const snap = buildMyrmidonHealthSnapshot();
    assert.equal(snap.totals.tracked, 100);
    assert.equal(snap.agents.length, 100);
    assert.equal(snap.hardMaxExposurePct, 50);
    assert.ok(snap.agents.every((a) => a.maySubmitOrders === false && a.measurable === true));
    assert.ok(snap.notes.length >= 1);
  });
});
