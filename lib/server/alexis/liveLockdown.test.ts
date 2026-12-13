import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALEXIS_LIVE_EXECUTION_HARD_OFF,
  coerceModeToPaperSafe,
  liveExecutionPermitted,
  liveLockdownSnapshot,
} from "./liveLockdown.js";

describe("Alexis live trading lockdown", () => {
  it("keeps hard-off engaged", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
  });

  it("denies live execution even when both env live flags are true", () => {
    const env = {
      ALEXIS_LIVE_TRADING_ENABLED: "true",
      TITAN_GATEWAY_LIVE_ENABLED: "true",
    };
    assert.equal(liveExecutionPermitted(env), false);
    const snap = liveLockdownSnapshot(env);
    assert.equal(snap.mayExecuteRealFills, false);
    assert.equal(snap.maySignOrBroadcast, false);
    assert.equal(snap.liveWorkersArmed, false);
    assert.equal(snap.envAlexisLive, true);
    assert.equal(snap.envGatewayLive, true);
    assert.match(snap.note, /hard lockdown|forbidden|Paper/i);
  });

  it("forces automated mode down to paper", () => {
    assert.equal(coerceModeToPaperSafe("automated"), "paper");
    assert.equal(coerceModeToPaperSafe("approval"), "approval");
    assert.equal(coerceModeToPaperSafe("paper"), "paper");
  });

  it("survives empty env (restart/deploy default)", () => {
    assert.equal(liveExecutionPermitted({}), false);
    assert.equal(liveLockdownSnapshot({}).hardOff, true);
  });
});
