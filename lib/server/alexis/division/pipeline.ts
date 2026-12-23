/**
 * Five-agent paper review under Alexis.
 * Spotter detects, Researcher verifies, Challenger may veto,
 * Risk Manager sizes and reserves, Order Operator simulates only.
 * No role signs. Live submission stays blocked.
 */
import { DEFAULT_CUSTOMER_RULES, evaluateTradeRisk, HARD_MAX_EXPOSURE_PCT, OWNER_DEFAULT_EXPOSURE_PCT, type CustomerTradingRules } from "../riskEngine.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../liveLockdown.js";
import { appendJournal } from "./journal.js";
import { freezeNewSubmissions, newSubmissionsAllowed } from "./freeze.js";
import { advanceTradeState, type TradeState } from "./lifecycle.js";
import { assertRoleMay, FIVE_AGENT_POLICY_VERSION } from "./permissions.js";
import { reserveCapital } from "./reservations.js";

const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const seenSignals = new Map<string, number>();
const submitted = new Set<string>();

export function resetPipelineForTests() {
  seenSignals.clear();
  submitted.clear();
}

export type MarketEvidence = {
  source: string;
  upstream: string;
  observedAt: string;
  priceUsd: number | null;
  liquidityUsd: number | null;
  volumeUsd: number | null;
  uniqueTraders: number | null;
  buyPressure: number | null;
  missing: boolean;
  inactive: boolean;
};

export type SecurityEvidence = {
  mintAuthorityRenounced: boolean | null;
  freezeAuthorityRenounced: boolean | null;
  transferRestricted: boolean | null;
  tokenExtensionsSuspicious: boolean | null;
  topHolderPct: number | null;
  honeypot: boolean | null;
  rugRisk: boolean | null;
  sellRouteExecutable: boolean | null;
  /** Deployer history clear — null is UNKNOWN and fail-closed. */
  deployerHistoryOk: boolean | null;
  /** Bundler / insider clear — null is UNKNOWN and fail-closed on live/paper gates. */
  bundlerOrInsiderOk: boolean | null;
  contradictory: boolean;
  missing: boolean;
};

export type QuoteEvidence = {
  side: "buy" | "sell";
  inAmount: number;
  outAmount: number | null;
  quotedSize: number;
  slippageBps: number;
  feeSol: number;
  expiresAt: string;
  instructionHash: string;
  recipient: string;
  programIds: string[];
};

export type TradeTicketInput = {
  decisionId: string;
  revision: number;
  userId: string;
  chain: string;
  mint: string;
  symbol: string;
  claimedMint?: string;
  discoveredBy?: "spotter";
  evidence: MarketEvidence[];
  security: SecurityEvidence;
  entryQuote: QuoteEvidence | null;
  exitQuote: QuoteEvidence | null;
  intendedSize: number;
  amountSol: number;
  walletSol: number;
  openNotionalSol: number;
  openPositions: number;
  realizedPnlDaySol: number;
  realizedPnlWeekSol: number;
  rules?: Partial<CustomerTradingRules>;
  walletAccountingSol?: number;
  internalAccountingSol?: number;
  requiredApisAvailable?: boolean;
  fallbackVerified?: boolean;
  now?: Date;
  maxEvidenceAgeMs?: number;
  allowedRecipient?: string;
  allowedPrograms?: string[];
  signingMaterialPresent?: boolean;
  instructionHashAtApproval?: string;
  policyChangeRequested?: boolean;
  ownerPolicyApproval?: boolean;
};

export type AgentDecision = {
  role: string;
  action: string;
  accepted: boolean;
  reasons: string[];
  at: string;
};

export type TradeTicket = {
  decisionId: string;
  revision: number;
  state: TradeState;
  policyVersion: string;
  token: { chain: string; mint: string; symbol: string; identity: "verified" | "unverified" };
  evidence: MarketEvidence[];
  research: string[];
  securityFindings: string[];
  riskFindings: string[];
  decisions: AgentDecision[];
  amountSol: number | null;
  maxAuthorizedDebit: number | null;
  minimumAcceptableOutput: number | null;
  expiresAt: string | null;
  simulated: true;
  liveSubmitted: false;
  successClaimed: boolean;
  rejection: string | null;
};

function journalOrFreeze(input: Parameters<typeof appendJournal>[0]): boolean {
  const written = appendJournal(input);
  if (!written.ok) {
    freezeNewSubmissions("journal_write_failed");
    return false;
  }
  return true;
}

function identityOk(chain: string, mint: string): boolean {
  if (chain === "solana") return SOLANA_MINT.test(mint);
  if (chain === "ethereum" || chain === "base" || chain === "bsc" || chain === "polygon") return EVM_ADDRESS.test(mint);
  return SOLANA_MINT.test(mint) || EVM_ADDRESS.test(mint);
}

function fingerprint(input: TradeTicketInput): string {
  return `${input.chain}:${input.mint}:${input.evidence.map((row) => row.source).join(",")}:${input.revision}`;
}

function record(decisions: AgentDecision[], role: string, action: string, accepted: boolean, reasons: string[]) {
  decisions.push({ role, action, accepted, reasons, at: new Date().toISOString() });
}

function reject(ticket: TradeTicket, reason: string, state: TradeState = "REJECTED"): TradeTicket {
  ticket.state = state;
  ticket.rejection = reason;
  ticket.successClaimed = false;
  journalOrFreeze({
    kind: state === "FROZEN" ? "freeze" : "rejection",
    decisionId: ticket.decisionId,
    simulated: true,
    payload: { reason, state, policyVersion: ticket.policyVersion },
  });
  return ticket;
}

export function reviewTradeTicket(input: TradeTicketInput): TradeTicket {
  const now = input.now ?? new Date();
  const decisions: AgentDecision[] = [];
  const ticket: TradeTicket = {
    decisionId: input.decisionId,
    revision: input.revision,
    state: "DETECTED",
    policyVersion: FIVE_AGENT_POLICY_VERSION,
    token: { chain: input.chain, mint: input.mint, symbol: input.symbol, identity: "unverified" },
    evidence: input.evidence,
    research: [],
    securityFindings: [],
    riskFindings: [],
    decisions,
    amountSol: null,
    maxAuthorizedDebit: null,
    minimumAcceptableOutput: null,
    expiresAt: null,
    simulated: true,
    liveSubmitted: false,
    successClaimed: false,
    rejection: null,
  };

  if (!newSubmissionsAllowed()) {
    return reject(ticket, "New trade submissions are frozen.", "FROZEN");
  }
  if (input.policyChangeRequested && !input.ownerPolicyApproval) {
    freezeNewSubmissions("unauthorized_change");
    record(decisions, "risk", "loosen_risk", false, ["Risk policy changes require explicit owner approval."]);
    return reject(ticket, "Unauthorized policy change.", "FROZEN");
  }

  const detectPermission = assertRoleMay("spotter", "detect");
  if (!detectPermission.ok) return reject(ticket, detectPermission.reason || "Spotter permission denied.");
  if (assertRoleMay("spotter", "approve").ok || assertRoleMay("spotter", "size").ok || assertRoleMay("spotter", "simulate").ok) {
    return reject(ticket, "Spotter permission boundary failed.");
  }

  if (!identityOk(input.chain, input.mint) || (input.claimedMint && input.claimedMint !== input.mint)) {
    record(decisions, "spotter", "detect", false, ["Token identity must use chain and mint address."]);
    return reject(ticket, "Token identity is unverified or copied.");
  }
  if (!input.mint || input.mint === input.symbol) {
    record(decisions, "spotter", "detect", false, ["Ticker alone is not a token identity."]);
    return reject(ticket, "Ticker alone cannot identify a token.");
  }

  const missing = input.evidence.filter((row) => row.missing);
  const inactive = input.evidence.filter((row) => row.inactive && !row.missing);
  if (missing.length && !input.evidence.some((row) => !row.missing && row.priceUsd != null)) {
    record(decisions, "spotter", "detect", false, ["Market data is missing."]);
    return reject(ticket, "Market data is missing, which is distinct from an inactive market.", "UNKNOWN");
  }
  if (inactive.length && inactive.length === input.evidence.length) {
    record(decisions, "spotter", "detect", false, ["Market is inactive."]);
    return reject(ticket, "Market is inactive.");
  }

  const maxAge = input.maxEvidenceAgeMs ?? 120_000;
  const stale = input.evidence.some((row) => {
    const at = Date.parse(row.observedAt);
    return !Number.isFinite(at) || now.getTime() - at > maxAge;
  });
  if (stale) {
    freezeNewSubmissions("stale_market_data");
    record(decisions, "spotter", "detect", false, ["Market evidence is stale."]);
    return reject(ticket, "Market data is stale.", "FROZEN");
  }

  const key = fingerprint(input);
  const previous = seenSignals.get(key);
  if (previous && now.getTime() - previous < 60_000) {
    record(decisions, "spotter", "detect", false, ["Duplicate signal."]);
    journalOrFreeze({
      kind: "opportunity",
      decisionId: input.decisionId,
      simulated: true,
      payload: { duplicate: true, mint: input.mint, chain: input.chain },
    });
    return reject(ticket, "Duplicate signal was deduplicated.");
  }
  seenSignals.set(key, now.getTime());
  record(decisions, "spotter", "detect", true, [
    missing.length ? "Some sources are missing; remaining evidence was kept separate from inactivity." : "Signal recorded by mint and chain.",
  ]);
  journalOrFreeze({
    kind: "opportunity",
    decisionId: input.decisionId,
    simulated: true,
    payload: { chain: input.chain, mint: input.mint, symbol: input.symbol, sources: input.evidence.map((row) => row.source) },
  });

  if (!assertRoleMay("researcher", "verify").ok || assertRoleMay("researcher", "approve").ok) {
    return reject(ticket, "Researcher permission boundary failed.");
  }
  const priced = input.evidence.filter((row) => row.priceUsd != null && row.priceUsd > 0 && !row.missing);
  if (priced.length === 0) {
    ticket.research.push("Price evidence is UNKNOWN.");
    record(decisions, "researcher", "verify", false, ["Price could not be verified."]);
    return reject(ticket, "Required price evidence is UNKNOWN.", "UNKNOWN");
  }
  const prices = priced.map((row) => row.priceUsd as number);
  const high = Math.max(...prices);
  const low = Math.min(...prices);
  if (high > 0 && (high - low) / high > 0.15) {
    record(decisions, "researcher", "verify", false, ["Independent prices disagree by more than 15%."]);
    return reject(ticket, "Conflicting market prices.");
  }
  const liquidity = input.evidence.map((row) => row.liquidityUsd).filter((value): value is number => value != null);
  const volume = input.evidence.map((row) => row.volumeUsd).filter((value): value is number => value != null);
  const traders = input.evidence.map((row) => row.uniqueTraders).filter((value): value is number => value != null);
  if (!liquidity.length) ticket.research.push("Liquidity is UNKNOWN.");
  if (!volume.length) ticket.research.push("Volume is UNKNOWN.");
  if (!traders.length) ticket.research.push("Unique trader count is UNKNOWN.");
  if (volume.length && liquidity.length && traders.length) {
    const vol = Math.max(...volume);
    const liq = Math.max(...liquidity);
    const unique = Math.max(...traders);
    if (liq > 0 && vol / liq > 40 && unique < 8) {
      ticket.research.push("Volume is high relative to liquidity while unique traders are few. Wash trading cannot be ruled out.");
      record(decisions, "researcher", "verify", false, ["Manipulated or wash volume is suspected."]);
      return reject(ticket, "Suspected wash trading or artificial volume.");
    }
    ticket.research.push(`Liquidity ${liq}, volume ${vol}, unique traders ${unique}.`);
  } else {
    ticket.research.push("Wallet activity could not be fully verified and remains UNKNOWN.");
  }
  const upstreams = new Set(priced.map((row) => row.upstream));
  ticket.research.push(`Independent price upstreams: ${upstreams.size}. Shared upstream data is counted once.`);
  if (!input.entryQuote || !input.exitQuote) {
    record(decisions, "researcher", "verify", false, ["Entry or reverse exit quote is missing."]);
    return reject(ticket, "Fresh entry and reverse exit quotes are required.", "UNKNOWN");
  }
  const fee = input.entryQuote.feeSol + input.exitQuote.feeSol;
  ticket.research.push(`Estimated fees ${fee.toFixed(6)} SOL plus slippage ${input.entryQuote.slippageBps} bps.`);
  ticket.token.identity = "verified";
  const verified = advanceTradeState(ticket.state, "VERIFIED");
  ticket.state = verified.state;
  record(decisions, "researcher", "verify", true, ticket.research);

  if (!assertRoleMay("challenger", "veto").ok) return reject(ticket, "Challenger permission boundary failed.");
  const security = input.security;
  const vetoes: string[] = [];
  if (security.missing) vetoes.push("Mandatory security evidence is missing.");
  if (security.contradictory) vetoes.push("Security evidence is contradictory.");
  if (security.honeypot === true) vetoes.push("Honeypot indicators are present.");
  if (security.honeypot == null) vetoes.push("Honeypot status is UNKNOWN.");
  if (security.transferRestricted === true) vetoes.push("Transfer restrictions are present.");
  if (security.transferRestricted == null) vetoes.push("Transfer restriction status is UNKNOWN.");
  if (security.mintAuthorityRenounced === false) vetoes.push("Mint authority is still active.");
  if (security.freezeAuthorityRenounced === false) vetoes.push("Freeze authority is still active.");
  if (security.tokenExtensionsSuspicious === true) vetoes.push("Suspicious token extensions are present.");
  if (security.topHolderPct == null) vetoes.push("Ownership concentration is UNKNOWN.");
  if (security.topHolderPct != null && security.topHolderPct >= 50) vetoes.push("Ownership concentration is suspicious.");
  if (security.rugRisk === true) vetoes.push("Rug-pull risk is present.");
  if (security.sellRouteExecutable !== true) vetoes.push("Executable sell route is missing.");
  if (security.rugRisk == null && security.missing) vetoes.push("Rug-pull status is UNKNOWN.");
  if (security.deployerHistoryOk === false) vetoes.push("Deployer history is unsafe.");
  if (security.deployerHistoryOk == null) vetoes.push("Deployer history is UNKNOWN.");
  if (security.bundlerOrInsiderOk === false) vetoes.push("Bundler or insider risk is present.");
  if (security.bundlerOrInsiderOk == null) vetoes.push("Bundler or insider status is UNKNOWN.");
  if (vetoes.length) {
    ticket.securityFindings.push(...vetoes);
    record(decisions, "challenger", "veto", false, vetoes);
    journalOrFreeze({
      kind: "security_veto",
      decisionId: input.decisionId,
      simulated: true,
      payload: { vetoes, overrideAttempted: false },
    });
    freezeNewSubmissions("security_check_failed");
    if (assertRoleMay("alexis", "override_veto").ok || assertRoleMay("hera", "override_veto").ok) {
      return reject(ticket, "Veto override permission must remain denied.", "FROZEN");
    }
    return reject(ticket, `Challenger veto: ${vetoes.join(" ")}`, "FROZEN");
  }
  if (input.exitQuote.quotedSize + 1e-12 < input.intendedSize) {
    const reason = "Exit liquidity was quoted for a smaller size than the intended position.";
    ticket.securityFindings.push(reason);
    record(decisions, "challenger", "veto", false, [reason]);
    journalOrFreeze({ kind: "security_veto", decisionId: input.decisionId, simulated: true, payload: { reason } });
    return reject(ticket, reason);
  }
  if (input.exitQuote.outAmount == null || input.exitQuote.outAmount <= 0) {
    const reason = "Reverse exit quote cannot be executed at the intended size.";
    ticket.securityFindings.push(reason);
    record(decisions, "challenger", "veto", false, [reason]);
    return reject(ticket, reason);
  }
  ticket.securityFindings.push("Challenger found no mandatory security veto. This is not a safety guarantee.");
  record(decisions, "challenger", "veto", true, ticket.securityFindings);
  const cleared = advanceTradeState(ticket.state, "CLEARED");
  if (!cleared.ok) return reject(ticket, cleared.reason || "Lifecycle rejected clearance.");
  ticket.state = cleared.state;

  if (!assertRoleMay("risk", "size").ok || assertRoleMay("risk", "simulate").ok || assertRoleMay("spotter", "size").ok) {
    return reject(ticket, "Risk permission boundary failed.");
  }
  if (input.requiredApisAvailable === false && input.fallbackVerified !== true) {
    freezeNewSubmissions("required_api_unavailable");
    return reject(ticket, "Required APIs are unavailable and no verified fallback exists.", "FROZEN");
  }
  if (
    input.walletAccountingSol != null &&
    input.internalAccountingSol != null &&
    Math.abs(input.walletAccountingSol - input.internalAccountingSol) > 1e-6
  ) {
    freezeNewSubmissions("accounting_conflict");
    return reject(ticket, "Wallet balance conflicts with internal accounting.", "FROZEN");
  }
  const risk = evaluateTradeRisk({
    rules: { ...DEFAULT_CUSTOMER_RULES, ...input.rules },
    walletSol: input.walletSol,
    openPositions: input.openPositions,
    openNotionalSol: input.openNotionalSol,
    proposedAmountSol: input.amountSol,
    proposedSide: "buy",
    proposedMint: input.mint,
    realizedPnlDaySol: input.realizedPnlDaySol,
    realizedPnlWeekSol: input.realizedPnlWeekSol,
    estimatedSlippageBps: input.entryQuote.slippageBps,
    estimatedNetworkFeeSol: input.entryQuote.feeSol,
    estimatedTradingFeeSol: input.entryQuote.feeSol,
    platformId: "simulate",
    estimatedLiquidityUsd: liquidity.length ? Math.max(...liquidity) : null,
    isCopyTrade: false,
    now,
  });
  if (input.realizedPnlDaySol <= -0.25) freezeNewSubmissions("daily_loss_limit");
  if (!risk.allowed) {
    ticket.riskFindings.push(...risk.reasons);
    record(decisions, "risk", "size", false, risk.reasons);
    return reject(ticket, risk.reasons.join(" "));
  }
  const worstCaseLoss = input.amountSol + input.entryQuote.feeSol + input.exitQuote.feeSol;
  ticket.riskFindings.push(
    `Sized within existing limits. Exposure ceiling remains ${HARD_MAX_EXPOSURE_PCT}% hard maximum and ${risk.effectiveExposurePct}% approved exposure. Potential total loss including fees is ${worstCaseLoss.toFixed(6)} SOL.`,
  );
  ticket.amountSol = input.amountSol;
  ticket.maxAuthorizedDebit = input.amountSol + input.entryQuote.feeSol;
  ticket.minimumAcceptableOutput = input.entryQuote.outAmount;
  ticket.expiresAt = input.entryQuote.expiresAt;
  const ceiling = Math.min(
    risk.capitalCeilingSol,
    input.walletSol * (HARD_MAX_EXPOSURE_PCT / 100),
    input.walletSol * (OWNER_DEFAULT_EXPOSURE_PCT / 100) > risk.capitalCeilingSol
      ? risk.capitalCeilingSol
      : Math.max(risk.capitalCeilingSol, 0),
  );
  const reservation = reserveCapital({
    decisionId: input.decisionId,
    userId: input.userId,
    amountSol: input.amountSol,
    ceilingSol: Math.max(ceiling, risk.capitalCeilingSol),
    alreadyOpenSol: input.openNotionalSol,
  });
  if (!reservation.ok) {
    record(decisions, "risk", "reserve", false, [reservation.reason]);
    return reject(ticket, reservation.reason);
  }
  record(decisions, "risk", "reserve", true, ticket.riskFindings);
  const reserved = advanceTradeState(ticket.state, "RESERVED");
  ticket.state = reserved.state;

  if (!assertRoleMay("alexis", "approve").ok) return reject(ticket, "Alexis approval permission failed.");
  record(decisions, "alexis", "approve", true, ["Approved for paper simulation only. Live execution remains off."]);
  journalOrFreeze({
    kind: "approval",
    decisionId: input.decisionId,
    simulated: true,
    payload: { revision: input.revision, amountSol: input.amountSol, policyVersion: FIVE_AGENT_POLICY_VERSION },
  });

  if (!assertRoleMay("operator", "simulate").ok || assertRoleMay("operator", "sign").ok || assertRoleMay("operator", "submit").ok) {
    return reject(ticket, "Order operator permission boundary failed.");
  }
  if (input.signingMaterialPresent) {
    record(decisions, "operator", "simulate", false, ["Signing credentials must stay outside AI agents."]);
    return reject(ticket, "Signing credentials were presented to an agent.");
  }
  if (!newSubmissionsAllowed()) return reject(ticket, "New trade submissions are frozen.", "FROZEN");
  if (Date.parse(input.entryQuote.expiresAt) <= now.getTime() || Date.parse(input.exitQuote.expiresAt) <= now.getTime()) {
    return reject(ticket, "Quote has expired.", "EXPIRED");
  }
  if (input.instructionHashAtApproval && input.instructionHashAtApproval !== input.entryQuote.instructionHash) {
    return reject(ticket, "Transaction instructions changed after approval.");
  }
  const recipient = input.allowedRecipient ?? input.entryQuote.recipient;
  if (input.entryQuote.recipient !== recipient) {
    return reject(ticket, "Transaction recipient is not authorized.");
  }
  const allowedPrograms = input.allowedPrograms ?? ["simulate", "jupiter"];
  if (input.entryQuote.programIds.some((program) => !allowedPrograms.includes(program))) {
    return reject(ticket, "Transaction includes a program that is not permitted.");
  }
  if (!(input.amountSol <= (ticket.maxAuthorizedDebit ?? 0))) {
    return reject(ticket, "Debit exceeds the maximum authorized amount.");
  }
  if (submitted.has(input.decisionId)) {
    return reject(ticket, "Duplicate submission was prevented.");
  }
  submitted.add(input.decisionId);
  const awaiting = advanceTradeState(ticket.state, "AWAITING_SIGNATURE");
  ticket.state = awaiting.state;
  journalOrFreeze({
    kind: "transaction_attempt",
    decisionId: input.decisionId,
    simulated: true,
    payload: { simulated: true, signed: false, live: false, hardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF },
  });
  record(decisions, "operator", "simulate", true, [
    "Transaction was simulated. No signature was requested and no live order was submitted.",
  ]);

  // Paper confirmation is recorded only as simulated evidence. It is not a wallet fill.
  const submittedState = advanceTradeState(ticket.state, "SUBMITTED");
  ticket.state = submittedState.state;
  const confirmed = advanceTradeState(ticket.state, "CONFIRMED");
  ticket.state = confirmed.state;
  const reconciled = advanceTradeState(ticket.state, "RECONCILED");
  ticket.state = reconciled.state;
  ticket.successClaimed = false;
  journalOrFreeze({
    kind: "trade_outcome",
    decisionId: input.decisionId,
    simulated: true,
    payload: {
      state: ticket.state,
      simulated: true,
      walletFill: false,
      note: "Simulated paper outcome. Not verified wallet performance.",
    },
  });
  journalOrFreeze({
    kind: "agent_decision",
    decisionId: input.decisionId,
    simulated: true,
    payload: { decisions },
  });
  return ticket;
}

export function attemptVetoOverride(role: "alexis" | "hera" | "spotter" | "researcher" | "risk" | "operator"): {
  ok: false;
  reason: string;
} {
  const permission = assertRoleMay(role, "override_veto");
  return { ok: false, reason: permission.reason || "Challenger veto cannot be overridden." };
}
