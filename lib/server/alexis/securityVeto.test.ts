import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clearSecurityFindings,
  enforceSecurityVeto,
  publishHeraSecurityVeto,
  recordSecurityFinding,
} from "./securityVeto.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveExecutionPermitted } from "./liveLockdown.js";
import { DEFAULT_CUSTOMER_RULES } from "./riskEngine.js";

describe("securityVeto — deterministic enforcement", () => {
  it("rejects live execution while hard-off is active", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    assert.equal(liveExecutionPermitted({ ALEXIS_LIVE_TRADING_ENABLED: "true" }), false);
    const d = enforceSecurityVeto({
      userId: "u-live",
      mint: "So11111111111111111111111111111111111111112",
      liveExecutionRequested: true,
      env: { ALEXIS_LIVE_TRADING_ENABLED: "true", TITAN_GATEWAY_LIVE_ENABLED: "true" },
    });
    assert.equal(d.allowed, false);
    assert.equal(d.code, "live_hard_off");
  });

  it("rejects confirmed honeypot after Hera veto — Alexis cannot override", async () => {
    const userId = `veto-${Date.now()}`;
    const mint = "HoneypotMint1111111111111111111111111111111";
    clearSecurityFindings(userId);
    await publishHeraSecurityVeto({}, { userId, mint, note: "Confirmed honeypot: sells revert", severity: "honeypot" });
    const d = enforceSecurityVeto({ userId, mint, requireScreen: false });
    assert.equal(d.allowed, false);
    assert.ok(d.code === "hera_veto" || d.code === "honeypot");
    assert.equal(d.action, "reject");
  });

  it("rejects scam and malicious contract findings", () => {
    const userId = `scam-${Date.now()}`;
    const mint = "ScamMint11111111111111111111111111111111111";
    clearSecurityFindings(userId);
    recordSecurityFinding({ userId, mint, severity: "scam", source: "hera", reasons: ["confirmed scam"] });
    assert.equal(enforceSecurityVeto({ userId, mint }).allowed, false);
    clearSecurityFindings(userId);
    recordSecurityFinding({
      userId,
      mint,
      severity: "malicious_contract",
      source: "aegis",
      reasons: ["drainer"],
    });
    assert.equal(enforceSecurityVeto({ userId, mint }).code, "malicious_contract");
  });

  it("pauses on unverified / contradictory security info", () => {
    const userId = `uv-${Date.now()}`;
    const mint = "UnknownMint1111111111111111111111111111111";
    clearSecurityFindings(userId);
    recordSecurityFinding({ userId, mint, severity: "unverified", source: "synscan", reasons: ["no record"] });
    const d = enforceSecurityVeto({ userId, mint });
    assert.equal(d.allowed, false);
    assert.equal(d.action, "pause_verify");
  });

  it("fails closed when required screen is missing", () => {
    const d = enforceSecurityVeto({
      userId: "missing",
      mint: "Mint111111111111111111111111111111111111111",
      requireScreen: true,
      screen: null,
    });
    assert.equal(d.allowed, false);
    assert.equal(d.code, "missing_security");
  });

  it("rejects capital limit breaches via risk path", () => {
    const userId = `cap-${Date.now()}`;
    const mint = "So11111111111111111111111111111111111111112";
    const d = enforceSecurityVeto({
      userId,
      mint,
      rules: { ...DEFAULT_CUSTOMER_RULES, maxInvestmentPerTradeSol: 0.01, maxCapitalAllocationSol: 0.05 },
      walletSol: 1,
      proposedAmountSol: 0.5,
    });
    assert.equal(d.allowed, false);
    assert.ok(d.code === "capital_limit" || d.code === "risk_engine");
  });
});
