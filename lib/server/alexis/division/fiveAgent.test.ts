import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";
import { freezeNewSubmissions, freezeSnapshot, resetFreezeForTests, resumeAfterFault } from "./freeze.js";
import { journalEntries, journalIntegrityOk, resetJournalForTests, separatePerformance, simulateJournalWriteFailure } from "./journal.js";
import { advanceTradeState } from "./lifecycle.js";
import { assertRoleMay, roleMay } from "./permissions.js";
import { inspectOpenPosition } from "./positions.js";
import { reviewTradeTicket, resetPipelineForTests, attemptVetoOverride, type TradeTicketInput } from "./pipeline.js";
import { resetReservationsForTests } from "./reservations.js";
import { independentConfirmations } from "../../intelligence/providerLayer.js";
import { acceptsInstall } from "./versionGate.js";

const MINT = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function fresh(overrides: Partial<TradeTicketInput> = {}): TradeTicketInput {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const observedAt = now.toISOString();
  const expiresAt = new Date(now.getTime() + 60_000).toISOString();
  return {
    decisionId: overrides.decisionId ?? `dec_${Math.random().toString(16).slice(2)}`,
    revision: 1,
    userId: "owner-test",
    chain: "solana",
    mint: MINT,
    symbol: "BONK",
    evidence: [
      {
        source: "dexscreener",
        upstream: "dexscreener",
        observedAt,
        priceUsd: 0.00002,
        liquidityUsd: 80_000,
        volumeUsd: 40_000,
        uniqueTraders: 40,
        buyPressure: 0.55,
        missing: false,
        inactive: false,
      },
      {
        source: "raydium",
        upstream: "raydium",
        observedAt,
        priceUsd: 0.0000204,
        liquidityUsd: 78_000,
        volumeUsd: 38_000,
        uniqueTraders: 36,
        buyPressure: 0.52,
        missing: false,
        inactive: false,
      },
    ],
    security: {
      mintAuthorityRenounced: true,
      freezeAuthorityRenounced: true,
      transferRestricted: false,
      tokenExtensionsSuspicious: false,
      topHolderPct: 10.62,
      honeypot: false,
      rugRisk: false,
      sellRouteExecutable: true,
      deployerHistoryOk: true,
      bundlerOrInsiderOk: true,
      contradictory: false,
      missing: false,
    },
    entryQuote: {
      side: "buy",
      inAmount: 0.05,
      outAmount: 1000,
      quotedSize: 0.05,
      slippageBps: 20,
      feeSol: 0.001,
      expiresAt,
      instructionHash: "abc",
      recipient: "paper-recipient",
      programIds: ["simulate"],
    },
    exitQuote: {
      side: "sell",
      inAmount: 1000,
      outAmount: 0.048,
      quotedSize: 0.05,
      slippageBps: 25,
      feeSol: 0.001,
      expiresAt,
      instructionHash: "def",
      recipient: "paper-recipient",
      programIds: ["simulate"],
    },
    intendedSize: 0.05,
    amountSol: 0.05,
    walletSol: 2,
    openNotionalSol: 0,
    openPositions: 0,
    realizedPnlDaySol: 0,
    realizedPnlWeekSol: 0,
    now,
    allowedRecipient: "paper-recipient",
    ...overrides,
  };
}

function resetAll() {
  resetJournalForTests();
  resetFreezeForTests();
  resetReservationsForTests();
  resetPipelineForTests();
}

test("permissions keep discovery separate from approval, sizing, and execution", () => {
  assert.equal(roleMay("spotter", "detect"), true);
  assert.equal(roleMay("spotter", "approve"), false);
  assert.equal(roleMay("spotter", "size"), false);
  assert.equal(roleMay("spotter", "simulate"), false);
  assert.equal(roleMay("researcher", "approve"), false);
  assert.equal(roleMay("challenger", "veto"), true);
  assert.equal(roleMay("alexis", "override_veto"), false);
  assert.equal(roleMay("hera", "override_veto"), false);
  assert.equal(roleMay("operator", "sign"), false);
  assert.equal(roleMay("operator", "submit"), false);
  assert.equal(assertRoleMay("risk", "loosen_risk").ok, false);
  assert.equal(attemptVetoOverride("hera").ok, false);
  assert.equal(attemptVetoOverride("alexis").ok, false);
});

test("verified paper ticket completes the simulated lifecycle without claiming a wallet fill", () => {
  resetAll();
  const ticket = reviewTradeTicket(fresh({ decisionId: "dec_ok" }));
  assert.equal(ticket.state, "RECONCILED");
  assert.equal(ticket.simulated, true);
  assert.equal(ticket.liveSubmitted, false);
  assert.equal(ticket.successClaimed, false);
  assert.equal(ticket.token.identity, "verified");
  assert.equal(ticket.policyVersion.startsWith("alexis-five-agent"), true);
  assert.equal(journalIntegrityOk(), true);
  assert.equal(separatePerformance().walletCount, 0);
  assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
});

test("fake or copied token identity is rejected", () => {
  resetAll();
  const copied = reviewTradeTicket(fresh({ decisionId: "dec_copy", claimedMint: "So11111111111111111111111111111111111111112" }));
  assert.equal(copied.state, "REJECTED");
  const ticker = reviewTradeTicket(fresh({ decisionId: "dec_ticker", mint: "BONK", symbol: "BONK" }));
  assert.equal(ticker.state, "REJECTED");
});

test("honeypot and transfer restrictions are vetoed", () => {
  resetAll();
  const honeypot = reviewTradeTicket(fresh({
    decisionId: "dec_honey",
    security: { ...fresh().security, honeypot: true },
  }));
  assert.equal(honeypot.state, "FROZEN");
  assert.match(honeypot.rejection ?? "", /Honeypot/);
  resetAll();
  const restricted = reviewTradeTicket(fresh({
    decisionId: "dec_restrict",
    security: { ...fresh().security, transferRestricted: true },
  }));
  assert.equal(restricted.state, "FROZEN");
});

test("missing exit liquidity at the intended size is rejected", () => {
  resetAll();
  const small = reviewTradeTicket(fresh({
    decisionId: "dec_small_exit",
    exitQuote: { ...fresh().exitQuote!, quotedSize: 0.001, outAmount: 0.001 },
  }));
  assert.equal(small.state, "REJECTED");
  resetAll();
  const none = reviewTradeTicket(fresh({
    decisionId: "dec_no_exit",
    exitQuote: { ...fresh().exitQuote!, outAmount: 0 },
  }));
  assert.equal(none.state, "REJECTED");
});

test("manipulated volume is rejected", () => {
  resetAll();
  const base = fresh({ decisionId: "dec_wash" });
  base.evidence = base.evidence.map((row) => ({ ...row, volumeUsd: 5_000_000, liquidityUsd: 40_000, uniqueTraders: 3 }));
  const ticket = reviewTradeTicket(base);
  assert.equal(ticket.state, "REJECTED");
  assert.match(ticket.rejection ?? "", /wash/i);
});

test("stale market data freezes new submissions", () => {
  resetAll();
  const base = fresh({ decisionId: "dec_stale" });
  base.evidence = base.evidence.map((row) => ({ ...row, observedAt: "2026-12-11T10:00:00.000Z" }));
  const ticket = reviewTradeTicket(base);
  assert.equal(ticket.state, "FROZEN");
  assert.equal(freezeSnapshot().frozen, true);
});

test("conflicting API prices are rejected", () => {
  resetAll();
  const base = fresh({ decisionId: "dec_conflict" });
  base.evidence[1] = { ...base.evidence[1], priceUsd: 0.00004 };
  const ticket = reviewTradeTicket(base);
  assert.equal(ticket.state, "REJECTED");
  assert.match(ticket.rejection ?? "", /Conflicting/);
});

test("duplicate signals and duplicate submissions are prevented", () => {
  resetAll();
  const first = reviewTradeTicket(fresh({ decisionId: "dec_dup_a" }));
  assert.equal(first.state, "RECONCILED");
  const second = reviewTradeTicket(fresh({ decisionId: "dec_dup_b" }));
  assert.equal(second.state, "REJECTED");
  assert.match(second.rejection ?? "", /Duplicate/);
});

test("concurrent capital reservation of the same decision is rejected", () => {
  resetAll();
  const first = reviewTradeTicket(fresh({ decisionId: "dec_reserve" }));
  assert.equal(first.state, "RECONCILED");
  resetPipelineForTests();
  const again = reviewTradeTicket(fresh({ decisionId: "dec_reserve" }));
  assert.equal(again.state, "REJECTED");
  assert.match(again.rejection ?? "", /already reserved|Duplicate/);
});

test("invalid recipient and changed instructions are rejected", () => {
  resetAll();
  const recipient = reviewTradeTicket(fresh({ decisionId: "dec_recipient", allowedRecipient: "someone-else" }));
  assert.equal(recipient.state, "REJECTED");
  resetAll();
  const changed = reviewTradeTicket(fresh({ decisionId: "dec_changed", instructionHashAtApproval: "old-hash" }));
  assert.equal(changed.state, "REJECTED");
});

test("unauthorized policy change freezes submissions", () => {
  resetAll();
  const ticket = reviewTradeTicket(fresh({ decisionId: "dec_policy", policyChangeRequested: true, ownerPolicyApproval: false }));
  assert.equal(ticket.state, "FROZEN");
  assert.equal(resumeAfterFault({ ownerAuthorized: false, reconciled: true }).ok, false);
});

test("failed journal writes freeze new submissions", () => {
  resetAll();
  simulateJournalWriteFailure(true);
  const ticket = reviewTradeTicket(fresh({ decisionId: "dec_journal" }));
  assert.equal(ticket.state, "FROZEN");
  assert.equal(freezeSnapshot().reasons.includes("journal_write_failed"), true);
});

test("missing security evidence is rejected and missing market data stays unknown", () => {
  resetAll();
  const missingSecurity = reviewTradeTicket(fresh({
    decisionId: "dec_nosec",
    security: { ...fresh().security, missing: true, honeypot: null },
  }));
  assert.equal(missingSecurity.state, "FROZEN");
  resetAll();
  const missingMarket = fresh({ decisionId: "dec_missing" });
  missingMarket.evidence = missingMarket.evidence.map((row) => ({ ...row, missing: true, priceUsd: null }));
  const ticket = reviewTradeTicket(missingMarket);
  assert.equal(ticket.state, "UNKNOWN");
  resetAll();
  const inactive = fresh({ decisionId: "dec_inactive" });
  inactive.evidence = inactive.evidence.map((row) => ({ ...row, inactive: true }));
  const idle = reviewTradeTicket(inactive);
  assert.equal(idle.state, "REJECTED");
  assert.match(idle.rejection ?? "", /inactive/);
});

test("accounting conflict and unavailable APIs freeze submissions", () => {
  resetAll();
  const conflict = reviewTradeTicket(fresh({
    decisionId: "dec_books",
    walletAccountingSol: 2,
    internalAccountingSol: 1.5,
  }));
  assert.equal(conflict.state, "FROZEN");
  resetAll();
  const apis = reviewTradeTicket(fresh({
    decisionId: "dec_api",
    requiredApisAvailable: false,
    fallbackVerified: false,
  }));
  assert.equal(apis.state, "FROZEN");
});

test("expired quotes, signing material, and disallowed programs are rejected", () => {
  resetAll();
  const expired = fresh({ decisionId: "dec_expired" });
  expired.entryQuote = { ...expired.entryQuote!, expiresAt: "2026-12-11T11:00:00.000Z" };
  assert.equal(reviewTradeTicket(expired).state, "EXPIRED");
  resetAll();
  assert.equal(reviewTradeTicket(fresh({ decisionId: "dec_sign", signingMaterialPresent: true })).state, "REJECTED");
  resetAll();
  const program = fresh({ decisionId: "dec_program" });
  program.entryQuote = { ...program.entryQuote!, programIds: ["unknown-program"] };
  assert.equal(reviewTradeTicket(program).state, "REJECTED");
});

test("lifecycle rejects skipped states and shared upstreams are not independent confirmation", () => {
  assert.equal(advanceTradeState("DETECTED", "RESERVED").ok, false);
  assert.equal(advanceTradeState("DETECTED", "VERIFIED").ok, true);
  assert.equal(
    independentConfirmations([
      { upstream: "dexscreener", ok: true },
      { upstream: "dexscreener", ok: true },
      { upstream: "raydium", ok: true },
    ]),
    2,
  );
});

test("position protection proposes an exit without guaranteeing a sale", () => {
  resetAll();
  const alert = inspectOpenPosition({
    id: "pos1",
    mint: MINT,
    chain: "solana",
    liquidityUsd: 1000,
    previousLiquidityUsd: 5000,
    exitPriceUsd: 1,
    previousExitPriceUsd: 2,
    permissionsChanged: true,
    suspiciousWhale: true,
    securityWarning: true,
    stopTriggered: true,
    openedAt: "2026-12-10T00:00:00.000Z",
    holdingLimitMs: 1000,
    unresolvedTransaction: true,
    walletSol: 1,
    accountingSol: 2,
  });
  assert.equal(alert.exitProposal, true);
  assert.equal(alert.guaranteedSale, false);
  assert.equal(alert.guaranteedMaxLoss, false);
  assert.equal(alert.reasons.some((reason) => /not a guaranteed sale/.test(reason)), true);
});

test("outdated builds are refused and locked Hera files remain present", () => {
  assert.equal(acceptsInstall({ versionCode: 6, minimumVersionCode: 7 }), false);
  assert.equal(acceptsInstall({ versionCode: 7, minimumVersionCode: 7 }), true);
  const css = readFileSync("src/hera-companion/companion.css");
  const main = readFileSync("src/hera-companion/main.tsx");
  assert.equal(css.length > 0, true);
  assert.equal(main.length > 0, true);
  freezeNewSubmissions("outdated_build");
  assert.equal(freezeSnapshot().frozen, true);
});

test("crash during submission does not invent a confirmed wallet fill", () => {
  resetAll();
  const ticket = reviewTradeTicket(fresh({ decisionId: "dec_crash" }));
  const outcomes = journalEntries().filter((entry) => entry.kind === "trade_outcome");
  assert.equal(ticket.successClaimed, false);
  assert.equal(outcomes.every((entry) => entry.payload.walletFill === false), true);
});
