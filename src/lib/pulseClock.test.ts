import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatPulseClock } from "./pulseClock.js";

describe("formatPulseClock", () => {
  it("does not say waiting while the first Pulse fetch is still in flight", () => {
    assert.equal(formatPulseClock(null, true), "Syncing Pulse…");
    assert.doesNotMatch(formatPulseClock(null, true), /Waiting for feed/);
  });

  it("says Pulse unavailable after a failed first fetch", () => {
    assert.equal(formatPulseClock(null, false), "Pulse unavailable");
  });

  it("shows a live clock once the board has an update time", () => {
    const stamp = Date.UTC(2026, 11, 24, 14, 6, 0);
    const text = formatPulseClock(stamp, false);
    assert.match(text, /^Updated /);
    assert.doesNotMatch(text, /Waiting for feed/);
  });
});
