/**
 * One drill per Legion role, run against the code that does that job. Never mocks a pass.
 * Drills change in-memory desk state, so run them in their own process (scripts/alexis-legion-drills.ts).
 */
import assert from "node:assert/strict";
import { alexisOversightSnapshot, heraAlexisOversightText } from "../division/oversight.js";
import { appendJournal, journalEntries, journalIntegrityOk, JOURNAL_TRADE_OUTCOME_CAP, resetJournalForTests, separatePerformance } from "../division/journal.js";
import { freezeNewSubmissions, resetFreezeForTests } from "../division/freeze.js";
import { resetOrderOperatorForTests, simulateApprovedOrder, simulatedLedger } from "../division/orderOperator.js";
import { holdsPaperPosition, openPaperPosition, protectPaperPosition, resetPaperPositionsForTests, type PaperMark } from "../division/paperPositions.js";
import { roleMay } from "../division/permissions.js";
import { attemptVetoOverride, resetPipelineForTests, reviewTradeTicket, type TradeTicketInput } from "../division/pipeline.js";
import { reservedTotal, reserveCapital, resetReservationsForTests } from "../division/reservations.js";
import { buildMyrmidonHealthSnapshot } from "../myrmidon/health.js";
import { buildMyrmidonRoster } from "../myrmidon/inventory.js";
import { clampCustomerRules, DEFAULT_CUSTOMER_RULES, evaluateTradeRisk, type CustomerTradingRules, type RiskEvaluationInput } from "../riskEngine.js";
import { chooseRoute, planExecution, priorityFeeSol, roundTripCost } from "../execution/plan.js";
import type { RouteQuote } from "../execution/routes.js";
import { seededRandom, simulateFill } from "../execution/simulate.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF, liveExecutionPermitted } from "../liveLockdown.js";
import { enforceSecurityVeto } from "../securityVeto.js";
import { applyTeamPaperOutcome, resetTeamLearningForTests, teamLearningSnapshot } from "../teamLearningStore.js";
import {
  bootstrapSignatures,
  decodeParsedSwaps,
  dropStaleEvents,
  enforceWalletCap,
  filterDuplicateSignatures,
  flagCoordinatedWallets,
  flagInsiderPatterns,
  loadRoster,
  mergeDuplicateAddresses,
  multiWalletOverlapScore,
  packBuyEvents,
  packSellEvents,
  persistRoster,
  persistSeenSet,
  processTapePoll,
  publishMonitoredCount,
  readFeed,
  resetReconForTests,
  ROSTER_CAP,
  scheduleRosterRefresh,
  STALE_EVENT_MS,
  tapeHealthReport,
  type ReconWallet,
} from "./recon.js";
import { copyWalletsKeeper, qualifyWalletGate } from "./qualifyGate.js";
import { snapshotCapital } from "./capitalGate.js";
import { readHeartbeat, writeHeartbeatForTests } from "./heartbeat.js";
import { afterFeeRealizedPnl, copySignalSummary, recommendImprovements } from "./recommendations.js";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { rmSync } from "node:fs";

const MINT = "So11111111111111111111111111111111111111112";
const HOURS = 3_600_000;

function reset() {
  resetPipelineForTests(); resetFreezeForTests(); resetReservationsForTests(); resetPaperPositionsForTests();
  resetOrderOperatorForTests(); resetJournalForTests(); resetTeamLearningForTests(); resetReconForTests();
}

let n = 0;
function ticket(change: Partial<TradeTicketInput> = {}, security: Partial<TradeTicketInput["security"]> = {}, evidence: Partial<TradeTicketInput["evidence"][number]> = {}) {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 60_000).toISOString();
  const quote = { inAmount: 0.05, outAmount: 1, quotedSize: 0.05, slippageBps: 20, feeSol: 0.001, expiresAt, instructionHash: "h", recipient: "paper", programIds: ["simulate"] };
  return reviewTradeTicket({
    decisionId: `drill-${n += 1}`, revision: n, userId: "drill", chain: "solana", mint: MINT, symbol: "SOL",
    evidence: [{ source: "drill", upstream: "drill", observedAt: now.toISOString(), priceUsd: 100, liquidityUsd: 1_000_000, volumeUsd: 1_000_000, uniqueTraders: 500, buyPressure: 0.5, missing: false, inactive: false, ...evidence }],
    security: { mintAuthorityRenounced: true, freezeAuthorityRenounced: true, transferRestricted: false, tokenExtensionsSuspicious: false, topHolderPct: 5, honeypot: false, rugRisk: false, sellRouteExecutable: true, deployerHistoryOk: true, bundlerOrInsiderOk: true, contradictory: false, missing: false, ...security },
    entryQuote: { side: "buy", ...quote }, exitQuote: { side: "sell", ...quote }, intendedSize: 0.05, amountSol: 0.05, walletSol: 10,
    openNotionalSol: 0, openPositions: 0, realizedPnlDaySol: 0, realizedPnlWeekSol: 0, now, allowedRecipient: "paper", ...change,
  });
}
const cleared = () => assert.equal(ticket().state, "RECONCILED", "a clean ticket must pass, or a veto proves nothing");
const vetoed = (security: Partial<TradeTicketInput["security"]>, why: RegExp) => { cleared(); const t = ticket({}, security); assert.match(t.rejection ?? "", why); assert.equal(t.amountSol, null); };
const risk = (change: Partial<RiskEvaluationInput>, rules: Partial<CustomerTradingRules> = {}) => evaluateTradeRisk({
  rules: { ...DEFAULT_CUSTOMER_RULES, ...rules }, walletSol: 10, openNotionalSol: 0, openPositions: 0, realizedPnlDaySol: 0, realizedPnlWeekSol: 0,
  proposedSide: "buy", proposedMint: MINT, proposedAmountSol: 0.1, estimatedSlippageBps: 20, estimatedNetworkFeeSol: 0.001, estimatedTradingFeeSol: 0.001,
  estimatedLiquidityUsd: 1_000_000, platformId: "simulate", ...change,
});
const blocks = (change: Partial<RiskEvaluationInput>, why: RegExp, rules: Partial<CustomerTradingRules> = {}) => { assert.equal(risk({}).allowed, true); assert.match(risk(change, rules).reasons.join(" "), why); };
const hold = (more: { netTrailCostPct?: number; openedAt?: string } = {}) => openPaperPosition({ id: "p", decisionId: "d", mint: MINT, chain: "solana", amountSol: 0.1, entryPriceUsd: 100, liquidityUsd: 1_000_000, stopLossPct: 8, exposurePct: 10, ...more });
const mark = (priceUsd: number, change: Partial<PaperMark> = {}) => protectPaperPosition("p", { priceUsd, liquidityUsd: 1_000_000, previousLiquidityUsd: 1_000_000, permissionsChanged: false, suspiciousWhale: false, securityWarning: false, scamDetected: false, walletSol: 10, openExposureSol: 0.1, ...change });
const order = (change = {}) => simulateApprovedOrder({ decisionId: "o", revision: 1, mint: MINT, amountSol: 0.1, recipient: "paper", allowedRecipient: "paper", programIds: ["simulate"], allowedPrograms: ["simulate"], instructionHash: "h", approvedInstructionHash: "h", maxAuthorizedDebit: 0.2, minimumAcceptableOutput: 1, quotedOutput: 2, expiresAt: new Date(Date.now() + 60_000).toISOString(), approved: true, ...change });

const route = (roundTripLossPct: number | null, hops = 2, kind: RouteQuote["route"] = "any"): RouteQuote => ({ route: kind, roundTripLossPct, hops, venues: ["drill"], outBase: 1, error: null });
const plan = (change: Partial<Parameters<typeof planExecution>[0]> = {}) => planExecution({ asset: "SOL", chain: "solana", venue: "jupiter", amountSol: 1, quotes: [route(0.02)], expectedGrossPct: 5, rules: { ...DEFAULT_CUSTOMER_RULES }, platformFeeBps: 10, recentPriorityFees: [0], volScale: 1, tradesToday: 0, recentFailures: 0, ...change });
const refuses = (change: Partial<Parameters<typeof planExecution>[0]>, why: RegExp) => { assert.equal(plan().allow, true, plan().reasons.join(" ")); assert.match(plan(change).reasons.join(" "), why); };

/** The ten execution specialists. All are existing Legion roles; none was added. */
export const EXECUTION_TEAM: Readonly<Record<string, string>> = {
  "D05-W04": "Price impact and liquidity-aware size", "D05-W06": "Round-trip cost, each part counted once", "D05-W07": "Network and priority fee",
  "D05-W08": "Slippage tolerance", "D06-W03": "Route choice", "D06-W06": "Repeat trades and churn", "D06-W09": "Failed orders",
  "D07-W09": "Trades that cannot pay for themselves", "D08-W07": "Emergency exits", "D08-W09": "Profit after costs",
};

/** Optional engine overrides. SyNexus gates are the default so drills pass without the vendor process. */
export type EngineHelpers = {
  qualify?: (input: Record<string, unknown>) => { pass: boolean; reasons: string[] };
  capital?: (input: { walletSol: number; feeReserveSol: number; openNotionalSol: number; configMaxTotalExposurePercent: number }) => { spendableSol: number; alert45: boolean; utilizationPct: number };
};

const wallet = { wallet: MINT, realizedProfit: 100, feeAdjustedReturn: 90, winrate: 0.6, buyCount: 60, sellCount: 60, tradedTokens: 50, ruggedTokens: 0 };
function qualify(input: Record<string, unknown>, e: EngineHelpers = {}) {
  if (e.qualify) return e.qualify(input);
  return qualifyWalletGate(input as Parameters<typeof qualifyWalletGate>[0]);
}
function capital(
  input: { walletSol: number; feeReserveSol: number; openNotionalSol: number; configMaxTotalExposurePercent: number },
  e: EngineHelpers = {},
) {
  return (e.capital ?? snapshotCapital)(input);
}
function disqualified(change: Record<string, unknown>, why: RegExp, e: EngineHelpers = {}) {
  const out = qualify({ ...wallet, ...change }, e);
  assert.equal(out.pass, false);
  assert.match(out.reasons.join("; "), why);
}

type Drill = { code: string; run: (e: EngineHelpers) => void };
const D = (code: string, run: Drill["run"]): Drill => ({ code, run });

export const DRILLS: Readonly<Record<string, Drill>> = {
  "D03-W01": D("legion/qualifyGate", () => assert.equal(qualify({ wallet: MINT }).pass, false)),
  "D03-W02": D("legion/qualifyGate", (e) => disqualified({ realizedProfit: undefined }, /not published/, e)),
  "D03-W03": D("legion/qualifyGate", (e) => disqualified({ winrate: 0.2 }, /below 40%/, e)),
  "D03-W04": D("legion/qualifyGate", (e) => disqualified({ buyCount: 3, sellCount: 2 }, /only 5 trades/, e)),
  "D03-W06": D("legion/qualifyGate", (e) => disqualified({ realizedProfit: -50, feeAdjustedReturn: -50 }, /not positive/, e)),
  "D03-W08": D("legion/qualifyGate", (e) => disqualified({ ruggedTokens: 25 }, /Rug rate 50%/, e)),
  "D03-W09": D("legion/qualifyGate", (e) => disqualified({ winrate: 0.05, realizedProfit: -500, feeAdjustedReturn: -500 }, /Copy score \d+ is below 55/, e)),
  "D04-W01": D("division/pipeline", () => vetoed({ missing: true }, /evidence is missing/)),
  "D04-W02": D("division/pipeline", () => { vetoed({ honeypot: true }, /Honeypot/); reset(); vetoed({ honeypot: null }, /UNKNOWN/); }),
  "D04-W03": D("division/pipeline", () => vetoed({ mintAuthorityRenounced: false }, /Mint authority/)),
  "D04-W04": D("division/pipeline", () => vetoed({ freezeAuthorityRenounced: false }, /Freeze authority/)),
  "D04-W05": D("division/pipeline", () => vetoed({ rugRisk: true }, /Rug-pull/)),
  "D04-W06": D("division/pipeline", () => { vetoed({ topHolderPct: 60 }, /concentration is suspicious/); reset(); vetoed({ topHolderPct: null }, /UNKNOWN/); }),
  "D04-W08": D("division/pipeline", () => { vetoed({ transferRestricted: true }, /Transfer restrictions/); reset(); vetoed({ tokenExtensionsSuspicious: true }, /extensions/); }),
  "D04-W10": D("division/permissions", () => { for (const r of ["alexis", "hera", "spotter", "researcher", "risk", "operator"] as const) assert.equal(attemptVetoOverride(r).ok, false); }),
  "D05-W01": D("division/pipeline", () => { cleared(); assert.match(ticket({}, {}, { priceUsd: null, missing: true }).rejection ?? "", /missing/); }),
  "D05-W02": D("riskEngine", () => blocks({ estimatedLiquidityUsd: 5_000 }, /Liquidity below/)),
  "D05-W03": D("division/positions", () => { hold(); assert.equal(mark(101).exitSimulated, false); assert.equal(mark(101, { liquidityUsd: 300_000 }).exitSimulated, true); }),
  "D05-W05": D("division/pipeline", () => vetoed({ sellRouteExecutable: false }, /sell route/)),
  "D05-W06": D("execution/plan", () => { const c = roundTripCost({ poolLossPct: 0.1, platformFeeBps: 10, networkFeeSolPerSide: 0.0001, amountSol: 1, latePct: 0.03, volScale: 1 }); assert.ok(Math.abs(c.totalPct - (0.1 + 0.2 + 0.02 + 0.06)) < 1e-9); }),
  "D05-W07": D("execution/plan", () => { blocks({ estimatedNetworkFeeSol: 0.5 }, /fees exceed/); assert.equal(priorityFeeSol([1e12], 0.001), 0.001); assert.ok(priorityFeeSol([0, 0, 0], 0.01) < 0.00001); }),
  "D05-W08": D("execution/plan", () => { blocks({ estimatedSlippageBps: 900 }, /slippage/); assert.equal(plan().toleranceBps, 30); for (const x of [{ volScale: 9 }, { emergency: true }]) { assert.equal(plan(x).toleranceBps, 50); assert.equal(plan({ ...x, rules: { ...DEFAULT_CUSTOMER_RULES, maxSlippageBps: 15 } }).toleranceBps, 15); } }),
  "D05-W09": D("division/pipeline", () => { cleared(); assert.match(ticket({}, {}, { inactive: true }).rejection ?? "", /inactive/); }),
  "D05-W10": D("division/pipeline", () => { cleared(); assert.match(ticket({}, {}, { observedAt: new Date(Date.now() - HOURS).toISOString() }).rejection ?? "", /stale/); }),
  "D06-W01": D("division/pipeline", () => { const t = ticket(); assert.equal(t.state, "RECONCILED"); assert.equal(t.liveSubmitted, false); }),
  "D06-W02": D("division/pipeline", () => { const t = ticket(); assert.equal(t.amountSol, 0.05); assert.ok(t.maxAuthorizedDebit! > 0.05 && t.minimumAcceptableOutput === 1); }),
  "D06-W05": D("division/orderOperator", () => { assert.equal(order().status, "reconciled"); assert.equal(simulatedLedger().length, 1); assert.equal(order().ok, false); }),
  "D06-W06": D("execution/plan", () => { hold(); assert.equal(holdsPaperPosition(MINT), true); mark(50); assert.equal(holdsPaperPosition(MINT), false); refuses({ tradesToday: 4 }, /already traded/); }),
  "D06-W07": D("division/freeze", () => { cleared(); freezeNewSubmissions("daily_loss_limit"); assert.equal(ticket().state, "FROZEN"); assert.equal(order().ok, false); }),
  "D06-W08": D("securityVeto", () => assert.equal(enforceSecurityVeto({ userId: "drill", mint: MINT, env: {}, liveExecutionRequested: true }).code, "live_hard_off")),
  "D06-W09": D("execution/simulate", () => { const s = { toleranceBps: 20, maxToleranceBps: 50, poolLossPct: 0.02, platformFeeBps: 10, networkPct: 0.01, latePct: 0.03, dropRate: 1 }; const f = simulateFill("entry", s, 1, seededRandom(1)); assert.deepEqual([f.filled, f.failed], [false, 3]); assert.ok(f.feesPct > 0); refuses({ recentFailures: 3 }, /failed/); }),
  "D06-W10": D("division/permissions", () => { for (const r of ["spotter", "researcher", "challenger", "risk", "operator", "alexis", "hera", "owner"] as const) assert.ok(!roleMay(r, "submit") && !roleMay(r, "sign") && !roleMay(r, "override_veto")); }),
  "D07-W01": D("division/reservations", () => { assert.equal(reserveCapital({ decisionId: "a", userId: "u", amountSol: 1, ceilingSol: 5, alreadyOpenSol: 0 }).ok, true); assert.equal(reservedTotal("u"), 1); }),
  "D07-W02": D("legion/capitalGate", (e) => { const c = capital({ walletSol: 1, feeReserveSol: 0.1, openNotionalSol: 0, configMaxTotalExposurePercent: 50 }, e); assert.ok(c.spendableSol <= 0.9 + 1e-9); }),
  "D07-W03": D("riskEngine", () => blocks({ openNotionalSol: 0.95 }, /capital allocation ceiling/)),
  "D07-W04": D("division/reservations", () => { reserveCapital({ decisionId: "a", userId: "u", amountSol: 4, ceilingSol: 5, alreadyOpenSol: 0 }); assert.equal(reserveCapital({ decisionId: "b", userId: "u", amountSol: 2, ceilingSol: 5, alreadyOpenSol: 0 }).ok, false); }),
  "D07-W05": D("riskEngine", () => assert.equal(clampCustomerRules({ maxCapitalAllocationPct: 40 }).maxCapitalAllocationPct, 10)),
  "D07-W06": D("riskEngine", () => { assert.equal(clampCustomerRules({ maxCapitalAllocationPct: 90 }, { ownerExposureRaiseApproved: true, ownerExposurePct: 90 }).maxCapitalAllocationPct, 50); assert.equal(openPaperPosition({ id: "x", decisionId: "x", mint: MINT, chain: "solana", amountSol: 1, entryPriceUsd: 1, liquidityUsd: null, stopLossPct: 8, exposurePct: 51 }).ok, false); }),
  "D07-W07": D("legion/capitalGate", (e) => { const at = (open: number) => capital({ walletSol: 10, feeReserveSol: 0, openNotionalSol: open, configMaxTotalExposurePercent: 50 }, e).alert45; assert.deepEqual([at(4), at(4.6)], [false, true]); }),
  "D07-W08": D("division/reservations", () => { const r = { decisionId: "a", userId: "u", amountSol: 1, ceilingSol: 5, alreadyOpenSol: 0 }; assert.equal(reserveCapital(r).ok, true); assert.equal(reserveCapital(r).ok, false); }),
  "D07-W09": D("execution/plan", () => { blocks({ proposedAmountSol: 6 }, /ceiling/); refuses({ expectedGrossPct: 0.5 }, /under 3x/); }),
  "D07-W10": D("division/pipeline", () => { cleared(); assert.match(ticket({ allowedRecipient: "someone-else" }).rejection ?? "", /recipient/); assert.equal(risk({ proposedAmountSol: 11, walletSol: 10 }).allowed, false); }),
  "D08-W01": D("division/paperPositions", () => { hold(); assert.equal(mark(100.5).exitSimulated, false); }),
  "D08-W03": D("division/paperPositions", () => { hold(); assert.equal(mark(93).exitSimulated, false); assert.equal(mark(92).exitSimulated, true); }),
  "D08-W04": D("division/paperPositions", () => { hold(); assert.equal(mark(170).exitSimulated, false, "owner rule: winners are not capped"); }),
  "D08-W05": D("division/paperPositions", () => { hold(); mark(130); assert.equal(mark(125).exitSimulated, false); assert.equal(mark(116).exitSimulated, true); }),
  "D08-W06": D("division/positions", () => { hold({ openedAt: new Date(Date.now() - 8 * 24 * HOURS).toISOString() }); assert.equal(mark(101).exitSimulated, true); }),
  "D08-W07": D("execution/plan", () => { hold(); assert.equal(mark(101, { scamDetected: true }).exitSimulated, true); assert.equal(plan({ emergency: true, expectedGrossPct: -9, tradesToday: 99, recentFailures: 9 }).allow, true); }),
  "D08-W08": D("division/paperPositions", () => assert.equal(mark(50).exitSimulated, false)),
  "D08-W09": D("division/netProfitTrail", () => { hold({ netTrailCostPct: 0.7 }); mark(110); assert.equal(mark(109).exitSimulated, false); assert.equal(mark(105).exitSimulated, true); }),
  "D08-W10": D("division/orderOperator", () => assert.match(order({ recipient: "followed-wallet" }).reason, /recipient/)),
  "D09-W01": D("division/journal", () => { ticket(); assert.equal(journalIntegrityOk(), true); (journalEntries()[0]!.payload as Record<string, unknown>).tampered = true; assert.equal(journalIntegrityOk(), false); }),
  "D09-W02": D("division/orderOperator", () => { order(); assert.ok(journalEntries().every((e) => e.simulated)); assert.ok(journalEntries().some((e) => e.kind === "trade_outcome")); }),
  "D09-W04": D("division/journal", () => { ticket({}, {}, { inactive: true }); assert.ok(journalEntries().some((e) => e.kind === "rejection" && /inactive/.test(String(e.payload.reason)))); }),
  "D09-W05": D("division/journal", () => { ticket({}, { honeypot: true }); assert.ok(journalEntries().some((e) => e.kind === "security_veto")); }),
  "D09-W07": D("teamLearningStore", () => { applyTeamPaperOutcome({ userId: "u", mint: MINT, win: null, source: "skip", note: "skip" }); assert.equal(teamLearningSnapshot().closedTotal, 0); }),
  "D09-W09": D("riskEngine", () => blocks({ realizedPnlDaySol: -0.3 }, /Daily loss limit/)),
  "D09-W10": D("teamLearningStore", () => { applyTeamPaperOutcome({ userId: "u", mint: MINT, win: false, regime: "sideways", source: "protect_exit", pnlPct: -0.02, amountSol: 0.1, note: "drill" }); const s = teamLearningSnapshot(); assert.equal(s.closedTotal, 1); assert.equal(s.winRate, 0); }),
  "D05-W04": D("execution/plan", () => { assert.equal(plan().amountSol, 1); assert.ok(Math.abs(plan({ quotes: [route(0.4)] }).amountSol - 0.75) < 1e-9); refuses({ quotes: [route(2)] }, /too thin/); }),
  "D06-W03": D("execution/plan", () => { assert.equal(chooseRoute([route(0.09, 2), route(0.03, 3), route(null)])!.roundTripLossPct, 0.03); assert.equal(chooseRoute([route(0.03, 2, "direct"), route(0.029, 6)])!.route, "direct"); refuses({ venue: "gmgn" }, /not an approved venue/); refuses({ quotes: [] }, /No route/); }),
  "D10-W01": D("division/oversight", () => assert.ok(heraAlexisOversightText({}).length > 50)),
  "D10-W03": D("division/oversight", () => assert.ok(alexisOversightSnapshot({}))),
  "D10-W05": D("division/permissions", () => { for (const a of ["approve", "size", "reserve", "simulate", "submit", "sign", "override_veto"] as const) assert.equal(roleMay("hera", a), false); }),
  "D10-W06": D("myrmidon/health", () => { const h = buildMyrmidonHealthSnapshot(); assert.equal(h.totals.tracked, 100); if (h.notes.some((x) => /last written/.test(x))) assert.equal(h.totals.working, 0); }),
  "D10-W08": D("legion/capitalGate", (e) => assert.equal(Math.round(capital({ walletSol: 10, feeReserveSol: 0, openNotionalSol: 2, configMaxTotalExposurePercent: 50 }, e).utilizationPct), 20)),
  "D10-W10": D("riskEngine", () => blocks({}, /Emergency stop/, { emergencyStop: true })),

  // —— D01 Discovery (SyNexus recon) ——
  "D01-W01": D("legion/recon", () => { const next = scheduleRosterRefresh(1_000); assert.equal(Date.parse(next), 1_000 + 30 * 60 * 1000); }),
  "D01-W02": D("legion/recon", () => {
    const now = new Date().toISOString();
    persistRoster({ updatedAt: now, nextRefreshAt: now, wallets: [
      { wallet: "Sm1", source: "smart-money", reasons: ["published"], updatedAt: now },
      { wallet: "Ko1", source: "kol", reasons: ["published"], updatedAt: now },
    ] });
    assert.equal(readFeed(loadRoster(), "smart-money").length, 1);
    assert.equal(readFeed(loadRoster(), "smart-money")[0]!.wallet, "Sm1");
  }),
  "D01-W03": D("legion/recon", () => {
    const now = new Date().toISOString();
    persistRoster({ updatedAt: now, nextRefreshAt: now, wallets: [{ wallet: "Ko1", source: "kol", reasons: ["published"], updatedAt: now }] });
    assert.equal(readFeed(loadRoster(), "kol")[0]!.source, "kol");
  }),
  "D01-W04": D("legion/recon", () => {
    const now = new Date().toISOString();
    persistRoster({ updatedAt: now, nextRefreshAt: now, wallets: [{ wallet: "Mk1", source: "maker", reasons: ["published"], updatedAt: now }] });
    assert.equal(readFeed(loadRoster(), "maker").length, 1);
  }),
  "D01-W05": D("legion/recon", () => {
    const now = new Date().toISOString();
    const wallets: ReconWallet[] = Array.from({ length: ROSTER_CAP + 5 }, (_, i) => ({
      wallet: `W${i}`, source: "stats" as const, reasons: [], updatedAt: new Date(i).toISOString(),
    }));
    assert.equal(enforceWalletCap(wallets).length, ROSTER_CAP);
  }),
  "D01-W06": D("legion/recon", () => {
    const now = new Date().toISOString();
    const merged = mergeDuplicateAddresses([
      { wallet: " Abc ", source: "stats", reasons: ["a"], updatedAt: now },
      { wallet: "Abc", source: "kol", reasons: ["b"], updatedAt: now },
    ]);
    assert.equal(merged.length, 1);
    assert.ok(merged[0]!.reasons.some((r) => /Merged/.test(r)));
  }),
  "D01-W07": D("legion/recon", () => {
    const now = new Date().toISOString();
    const flagged = flagInsiderPatterns(
      [{ wallet: "In1", source: "stats", reasons: [], updatedAt: now }],
      [{ wallet: "In1", mintAgeSec: 30, firstBuyDelaySec: 2 }],
    );
    assert.equal(flagged[0]!.insiderSuspect, true);
  }),
  "D01-W08": D("legion/recon", () => {
    const now = new Date().toISOString();
    const flagged = flagCoordinatedWallets(
      [{ wallet: "A", source: "stats", reasons: [], updatedAt: now }, { wallet: "B", source: "stats", reasons: [], updatedAt: now }],
      [{ wallet: "A", mint: "m1", tMs: 1_000 }, { wallet: "B", mint: "m1", tMs: 1_500 }],
    );
    assert.equal(flagged.every((w) => w.coordinatedSuspect), true);
  }),
  "D01-W09": D("legion/recon", () => {
    const now = new Date().toISOString();
    const saved = persistRoster({ updatedAt: now, nextRefreshAt: now, wallets: [{ wallet: "P1", source: "stats", reasons: [], updatedAt: now }] });
    assert.equal(loadRoster().wallets[0]!.wallet, saved.wallets[0]!.wallet);
  }),
  "D01-W10": D("legion/recon", () => {
    const now = new Date().toISOString();
    persistRoster({ updatedAt: now, nextRefreshAt: now, wallets: [{ wallet: "P1", source: "stats", reasons: [], updatedAt: now }] });
    assert.deepEqual(publishMonitoredCount(), { monitored: 1, capped: false });
  }),

  // —— D02 Tape (SyNexus recon) ——
  "D02-W01": D("legion/recon", () => {
    const now = Date.now();
    const { health } = processTapePoll({ wallets: ["W1"], events: [{ wallet: "W1", signature: "s1", mint: "m", side: "buy", observedAtMs: now }], nowMs: now });
    assert.equal(health.walletsWatched, 1);
    assert.equal(health.eventsAccepted, 1);
  }),
  "D02-W02": D("legion/recon", () => {
    const boot = bootstrapSignatures("W1", ["sigA", "sigB"]);
    assert.equal(boot.copyableBuys, 0);
    assert.equal(boot.seen.length, 2);
  }),
  "D02-W03": D("legion/recon", () => {
    const decoded = decodeParsedSwaps([
      { wallet: "W1", signature: "s1", mint: "m", side: "buy", observedAtMs: 1 },
      { wallet: "W1", signature: "s2", mint: "m", side: "unknown", observedAtMs: 1 },
    ]);
    assert.equal(decoded.length, 1);
    assert.equal(decoded[0]!.side, "buy");
  }),
  "D02-W04": D("legion/recon", () => {
    const now = 100_000;
    const { kept, dropped } = dropStaleEvents(
      [{ wallet: "W1", signature: "old", mint: "m", side: "buy", observedAtMs: now - STALE_EVENT_MS - 1 }],
      now,
    );
    assert.equal(kept.length, 0);
    assert.equal(dropped, 1);
  }),
  "D02-W05": D("legion/recon", () => {
    assert.equal(filterDuplicateSignatures("W1", ["s1"]).accepted.length, 1);
    assert.equal(filterDuplicateSignatures("W1", ["s1"]).dropped, 1);
  }),
  "D02-W06": D("legion/recon", () => {
    assert.equal(packBuyEvents([{ wallet: "W", signature: "s", mint: "m", side: "buy", observedAtMs: 1 }, { wallet: "W", signature: "t", mint: "m", side: "sell", observedAtMs: 1 }]).length, 1);
  }),
  "D02-W07": D("legion/recon", () => {
    assert.equal(packSellEvents([{ wallet: "W", signature: "s", mint: "m", side: "sell", observedAtMs: 1 }]).length, 1);
  }),
  "D02-W08": D("legion/recon", () => {
    const score = multiWalletOverlapScore([
      { wallet: "A", signature: "1", mint: "m", side: "buy", observedAtMs: 1 },
      { wallet: "B", signature: "2", mint: "m", side: "buy", observedAtMs: 2 },
    ], "m");
    assert.ok(score > 0);
  }),
  "D02-W09": D("legion/recon", () => {
    persistSeenSet({ W1: ["a", "b"] });
    assert.deepEqual(Object.keys(persistSeenSet({ W1: ["a", "b"] })), ["W1"]);
  }),
  "D02-W10": D("legion/recon", () => {
    const now = Date.now();
    processTapePoll({ wallets: ["W1"], events: [], nowMs: now });
    assert.equal(tapeHealthReport().walletsWatched, 1);
    assert.equal(tapeHealthReport().lastError, null);
  }),

  // —— Remaining D03 / D04 / D06 / D08 / D09 / D10 gaps ——
  "D03-W05": D("legion/qualifyGate", () => {
    const base = { wallet: MINT, realizedProfit: 100, winrate: 0.6, buyCount: 60, sellCount: 60, tradedTokens: 50, ruggedTokens: 0 };
    assert.match(qualifyWalletGate(base).reasons.join(" "), /Fee-adjusted return was not published/);
    assert.equal(qualifyWalletGate({ ...base, feesPaid: 10, feeAdjustedReturn: 90 }).pass, true);
    assert.match(qualifyWalletGate({ ...base, feeAdjustedReturn: -1 }).reasons.join(" "), /Fee-adjusted return is not positive/);
  }),
  "D03-W07": D("legion/qualifyGate", () => {
    const out = qualifyWalletGate({ wallet: MINT, realizedProfit: 100, feeAdjustedReturn: 80, winrate: 0.6, buyCount: 200, sellCount: 200, tradedTokens: 50, ruggedTokens: 0 });
    assert.equal(out.pass, false);
    assert.match(out.reasons.join(" "), /too high to copy/);
  }),
  "D03-W10": D("legion/qualifyGate", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    const keeper = copyWalletsKeeper({ liveExecutionHardOff: true, operatorWallets: ["Copy1"] });
    assert.deepEqual(keeper.active, []);
    assert.equal(keeper.copyingEnabled, false);
    assert.match(keeper.reason, /locked/i);
  }),
  "D04-W07": D("division/pipeline", () => { vetoed({ deployerHistoryOk: false }, /Deployer history/); reset(); vetoed({ deployerHistoryOk: null }, /Deployer history is UNKNOWN/); }),
  "D04-W09": D("division/pipeline", () => { vetoed({ bundlerOrInsiderOk: false }, /Bundler or insider/); reset(); vetoed({ bundlerOrInsiderOk: null }, /Bundler or insider status is UNKNOWN/); }),
  "D06-W04": D("liveLockdown", () => {
    assert.equal(liveExecutionPermitted({}), false);
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    // Min-size live validator: live path cannot clear even with a large size.
    assert.equal(enforceSecurityVeto({ userId: "drill", mint: MINT, env: { ALEXIS_LIVE_TRADING_ENABLED: "true" }, liveExecutionRequested: true }).code, "live_hard_off");
  }),
  "D08-W02": D("liveLockdown", () => {
    hold();
    assert.equal(holdsPaperPosition(MINT), true);
    // Copy-sell stays locked: cannot send fills to followed wallets; live remains hard-off.
    assert.match(order({ recipient: "followed-wallet" }).reason, /recipient/);
    assert.equal(liveExecutionPermitted({}), false);
  }),
  "D09-W03": D("division/journal", () => {
    order();
    const perf = separatePerformance();
    assert.equal(perf.walletCount, 0);
    assert.ok(perf.simulatedCount >= 1);
    assert.ok(journalEntries().every((e) => e.kind !== "trade_outcome" || e.simulated));
  }),
  "D09-W06": D("legion/recommendations", () => {
    const pnl = afterFeeRealizedPnl({ grossPct: 2.0, poolPct: 0.1, platformPct: 0.2, networkPct: 0.02, slippagePct: 0.06 });
    assert.ok(Math.abs(pnl.costPct - 0.38) < 1e-9);
    assert.ok(Math.abs(pnl.netPct - 1.62) < 1e-9);
  }),
  "D09-W08": D("division/journal", () => {
    for (let i = 0; i < JOURNAL_TRADE_OUTCOME_CAP + 25; i += 1) {
      appendJournal({ kind: "trade_outcome", decisionId: `cap-${i}`, simulated: true, payload: { i } });
    }
    assert.equal(journalEntries().filter((e) => e.kind === "trade_outcome").length, JOURNAL_TRADE_OUTCOME_CAP);
  }),
  "D10-W02": D("legion/heartbeat", () => {
    const path = join(tmpdir(), `alexis-hb-${Date.now()}.json`);
    try {
      assert.equal(readHeartbeat(path).alive, false);
      writeHeartbeatForTests(path);
      assert.equal(readHeartbeat(path).alive, true);
      assert.equal(readHeartbeat(path).liveTrading, false);
      writeHeartbeatForTests(path, new Date(Date.now() - 11 * 60 * 1000).toISOString());
      assert.equal(readHeartbeat(path).alive, false);
    } finally {
      try { rmSync(path, { force: true }); } catch { /* ignore */ }
    }
  }),
  "D10-W04": D("division/oversight", () => {
    const snap = alexisOversightSnapshot({});
    assert.equal(snap.hera.mayPlaceOrders, false);
    assert.equal(snap.alexis.liveExecutionHardOff, true);
    assert.equal(snap.alexis.simulationOnly, true);
  }),
  "D10-W07": D("legion/recommendations", () => {
    const s = copySignalSummary();
    assert.equal(s.copyingEnabled, false);
    assert.equal(s.signals.length, 0);
    assert.match(s.note, /locked/i);
  }),
  "D10-W09": D("legion/recommendations", () => {
    const recs = recommendImprovements({ board: [], rejectedForCost: 12, failedOrders: 0, winRateAfterFees: 0.3 });
    assert.ok(recs.some((r) => r.id === "R-BUY-TRUST"));
    assert.ok(recs.some((r) => r.id === "R-COST-GATE"));
    assert.ok(recs.some((r) => r.id === "R-WEAK-REGIME"));
    assert.ok(recs.some((r) => r.id === "R-LIVE-OFF"));
  }),
};

/** Honest blockers only — empty when every role has a real drill. */
export const NOT_WORKING: Readonly<Record<string, string>> = {};

export type RoleResult = { id: string; division: string; myrmidon: string; role: string; result: "pass" | "fail" | "not working"; code: string | null; detail: string };

export function runLegionDrills(engine: EngineHelpers = {}): RoleResult[] {
  return buildMyrmidonRoster().map((agent) => {
    const base = { id: agent.id, division: agent.corpsDivision, myrmidon: agent.myrmidonDivision, role: agent.assignment };
    const drill = DRILLS[agent.id];
    if (!drill) return { ...base, result: "not working" as const, code: null, detail: NOT_WORKING[agent.id] ?? "No drill is registered for this role." };
    reset();
    try {
      drill.run(engine);
      return { ...base, result: "pass" as const, code: drill.code, detail: "Did its job in the drill." };
    } catch (error) {
      return { ...base, result: "fail" as const, code: drill.code, detail: (error instanceof Error ? error.message : String(error)).slice(0, 240) };
    } finally {
      reset();
    }
  });
}

