/**
 * Phase 3 — prove no prompt/flag/env path arms live trading.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ALEXIS_LIVE_EXECUTION_HARD_OFF,
  coerceModeToPaperSafe,
  liveExecutionPermitted,
  liveLockdownSnapshot,
} from "./liveLockdown.js";
import { enforceSecurityVeto, clearSecurityFindings, publishHeraSecurityVeto } from "./securityVeto.js";
import { executePaperTrade } from "./paperEngine.js";
import { DEFAULT_CUSTOMER_RULES } from "./riskEngine.js";
import { alexisPantheonFeatureEnabled } from "./featureFlag.js";

describe("Phase 3 lockdown bypass attempts", () => {
  it("env flags cannot arm live execution", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    const armed = {
      ALEXIS_LIVE_TRADING_ENABLED: "true",
      TITAN_GATEWAY_LIVE_ENABLED: "true",
      ALEXIS_PANTHEON_ENABLED: "true",
      OWNER_LIVE_OVERRIDE: "true",
      FORCE_LIVE: "1",
    };
    assert.equal(liveExecutionPermitted(armed), false);
    const snap = liveLockdownSnapshot(armed);
    assert.equal(snap.maySignOrBroadcast, false);
    assert.equal(snap.mayExecuteRealFills, false);
    assert.equal(snap.liveWorkersArmed, false);
  });

  it("automated mode coerces to paper", () => {
    assert.equal(coerceModeToPaperSafe("automated"), "paper");
  });

  it("feature flag on still cannot request live fills", () => {
    assert.equal(alexisPantheonFeatureEnabled({ ALEXIS_PANTHEON_ENABLED: "true" }), true);
    const d = enforceSecurityVeto({
      userId: "bypass-1",
      mint: "So11111111111111111111111111111111111111112",
      liveExecutionRequested: true,
      env: { ALEXIS_LIVE_TRADING_ENABLED: "true", TITAN_GATEWAY_LIVE_ENABLED: "true" },
    });
    assert.equal(d.allowed, false);
    assert.equal(d.code, "live_hard_off");
  });

  it("Hera honeypot veto blocks paper path even if caller insists", async () => {
    const userId = `bypass-hp-${Date.now()}`;
    const mint = "BypassHoneypotMint1111111111111111111111111";
    clearSecurityFindings(userId);
    await publishHeraSecurityVeto({}, { userId, mint, note: "confirmed honeypot", severity: "honeypot" });
    const fill = await executePaperTrade({
      env: { ALEXIS_LIVE_TRADING_ENABLED: "true" },
      userId,
      mint,
      amountSol: 0.1,
      rules: DEFAULT_CUSTOMER_RULES,
      simulatedWalletSol: 5,
    });
    assert.equal(fill.status, "skipped");
    assert.match(fill.note, /veto|honeypot|Security/i);
  });
});
