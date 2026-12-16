import { randomUUID } from "node:crypto";
import { measurePaperConditions } from "./paperMarket.js";
import { assessSwap } from "../market/buyGate.js";
import { enforceSecurityVeto } from "./securityVeto.js";
import { alexisLiveBlockedReason, alexisLiveTradingEnabled } from "./liveGate.js";
import { coerceModeToPaperSafe, liveLockdownSnapshot } from "./liveLockdown.js";
import { loadAlexisSettings } from "./persistence.js";
import { proposeTrade } from "./myrmidon/orchestrator.js";
import {
  clampCustomerRules,
  evaluateTradeRisk,
  type CustomerTradingRules,
  DEFAULT_CUSTOMER_RULES,
} from "./riskEngine.js";

export type AlexisMode = "paper" | "approval" | "automated";
export type AlexisStatus = "stopped" | "running" | "paused" | "emergency_stop";

export type AlexisRiskConfig = {
  budgetSol: number;
  maxLossSol: number;
  stopLossPct: number;
  takeProfitPct: number;
  maxTradesPerDay: number;
  maxOpenPositions: number;
  copyWallets: string[];
};

export type { CustomerTradingRules };

export type AlexisTradeRecord = {
  id: string;
  at: string;
  side: "buy" | "sell";
  mint: string;
  symbol: string;
  amountSol: number;
  pnlSol: number;
  mode: AlexisMode;
  status: "paper" | "pending_approval" | "rejected" | "blocked_live" | "skipped";
  note: string;
  feesSol?: number;
};

export type AlexisSession = {
  id: string;
  userId: string;
  scope: "member" | "owner";
  status: AlexisStatus;
  mode: AlexisMode;
  risk: AlexisRiskConfig;
  /** Full customer rule set enforced by deterministic risk engine. */
  customerRules: CustomerTradingRules;
  setupStep: number;
  realizedPnlSol: number;
  openPnlSol: number;
  feesPaidSol: number;
  trades: AlexisTradeRecord[];
  skippedTrades: AlexisTradeRecord[];
  lastRiskScreen: { at: string; mint: string; passed: boolean; detail: string } | null;
  updatedAt: string;
  createdAt: string;
  engine: {
    name: "Alexis";
    parent: "Synexus Titan AI";
    lead: "Hera";
    legion: "The Myrmidon Legion";
    source: "vendor/alexus-engine";
    liveEnabled: boolean;
    liveBlockedReason: string | null;
    simulationOnly: true;
    lockdown: ReturnType<typeof liveLockdownSnapshot>;
  };
};

const DEFAULT_RISK: AlexisRiskConfig = {
  budgetSol: 1,
  maxLossSol: 0.25,
  stopLossPct: 12,
  takeProfitPct: 25,
  maxTradesPerDay: 8,
  maxOpenPositions: 3,
  copyWallets: [],
};

/** Process-local multi-tenant sessions. Each member is isolated by userId. */
const sessionsByUser = new Map<string, AlexisSession>();

function nowIso() {
  return new Date().toISOString();
}

function clampRisk(input: Partial<AlexisRiskConfig> | undefined): AlexisRiskConfig {
  const next = { ...DEFAULT_RISK, ...(input ?? {}) };
  // Paper desk may size up to the same ceiling as customer capital rules (still simulation-only).
  next.budgetSol = Math.max(0.01, Math.min(10_000, Number(next.budgetSol) || DEFAULT_RISK.budgetSol));
  next.maxLossSol = Math.max(0.01, Math.min(next.budgetSol, Number(next.maxLossSol) || DEFAULT_RISK.maxLossSol));
  next.stopLossPct = Math.max(1, Math.min(80, Number(next.stopLossPct) || DEFAULT_RISK.stopLossPct));
  next.takeProfitPct = Math.max(1, Math.min(500, Number(next.takeProfitPct) || DEFAULT_RISK.takeProfitPct));
  next.maxTradesPerDay = Math.max(1, Math.min(200, Math.floor(Number(next.maxTradesPerDay) || DEFAULT_RISK.maxTradesPerDay)));
  next.maxOpenPositions = Math.max(1, Math.min(20, Math.floor(Number(next.maxOpenPositions) || DEFAULT_RISK.maxOpenPositions)));
  next.copyWallets = Array.isArray(next.copyWallets)
    ? next.copyWallets.map((w) => String(w).trim()).filter(Boolean).slice(0, 25)
    : [];
  return next;
}

function engineMeta(env: Record<string, string | undefined>) {
  const lockdown = liveLockdownSnapshot(env);
  return {
    name: "Alexis" as const,
    parent: "Synexus Titan AI" as const,
    lead: "Hera" as const,
    legion: "The Myrmidon Legion" as const,
    source: "vendor/alexus-engine" as const,
    liveEnabled: alexisLiveTradingEnabled(env),
    liveBlockedReason: alexisLiveBlockedReason(env),
    simulationOnly: true as const,
    lockdown,
  };
}

function syncLegacyRisk(rules: CustomerTradingRules): AlexisRiskConfig {
  return {
    budgetSol: rules.maxCapitalAllocationSol,
    maxLossSol: rules.dailyLossLimitSol,
    stopLossPct: rules.stopLossPct,
    takeProfitPct: rules.takeProfitPct,
    maxTradesPerDay: Math.max(8, Math.min(200, rules.maxSimultaneousPositions * 10)),
    maxOpenPositions: rules.maxSimultaneousPositions,
    copyWallets: rules.copyWallets,
  };
}


/** Load durable settings into the process-local session map when DB is available. */
export async function hydrateAlexisSessionFromDb(
  userId: string,
  scope: "member" | "owner",
  env: Record<string, string | undefined>,
): Promise<AlexisSession> {
  const session = getOrCreateAlexisSession(userId, scope, env);
  const row = await loadAlexisSettings(env, userId);
  if (!row || !row.durable) return session;
  if (row.customerRules && typeof row.customerRules === "object") {
    session.customerRules = clampCustomerRules(row.customerRules as Partial<CustomerTradingRules>);
    session.risk = syncLegacyRisk(session.customerRules);
  }
  session.setupStep = Math.max(1, Math.min(7, row.setupStep || 1));
  if (row.emergencyStop) {
    session.customerRules = { ...session.customerRules!, emergencyStop: true };
    session.status = session.status === "running" ? "emergency_stop" : session.status;
  }
  session.updatedAt = nowIso();
  return session;
}

export function getOrCreateAlexisSession(
  userId: string,
  scope: "member" | "owner",
  env: Record<string, string | undefined>,
): AlexisSession {
  const existing = sessionsByUser.get(userId);
  if (existing) {
    existing.engine = engineMeta(env);
    if (!existing.customerRules) existing.customerRules = { ...DEFAULT_CUSTOMER_RULES };
    if (existing.setupStep == null) existing.setupStep = 1;
    if (!existing.skippedTrades) existing.skippedTrades = [];
    if (existing.feesPaidSol == null) existing.feesPaidSol = 0;
    // Owner scope never shares storage with members — key is userId already isolated.
    return existing;
  }
  const created: AlexisSession = {
    id: randomUUID(),
    userId,
    scope,
    status: "stopped",
    mode: "paper",
    risk: { ...DEFAULT_RISK },
    customerRules: { ...DEFAULT_CUSTOMER_RULES },
    setupStep: 1,
    realizedPnlSol: 0,
    openPnlSol: 0,
    feesPaidSol: 0,
    trades: [],
    skippedTrades: [],
    lastRiskScreen: null,
    updatedAt: nowIso(),
    createdAt: nowIso(),
    engine: engineMeta(env),
  };
  sessionsByUser.set(userId, created);
  return created;
}

export function updateAlexisSession(
  userId: string,
  patch: {
    mode?: AlexisMode;
    risk?: Partial<AlexisRiskConfig>;
    customerRules?: Partial<CustomerTradingRules>;
    setupStep?: number;
  },
  env: Record<string, string | undefined>,
  scope: "member" | "owner",
): AlexisSession {
  const session = getOrCreateAlexisSession(userId, scope, env);
  if (!session.customerRules) session.customerRules = { ...DEFAULT_CUSTOMER_RULES };
  if (session.setupStep == null) session.setupStep = 1;
  if (!session.skippedTrades) session.skippedTrades = [];
  if (session.feesPaidSol == null) session.feesPaidSol = 0;

  if (patch.mode) {
    // Olympus: automated always coerces to paper; approval stays for wallet-sign intent only.
    session.mode = coerceModeToPaperSafe(patch.mode);
  }
  if (patch.risk) {
    session.risk = clampRisk({ ...session.risk, ...patch.risk });
    session.customerRules = clampCustomerRules({
      ...session.customerRules,
      maxCapitalAllocationSol: session.risk.budgetSol,
      dailyLossLimitSol: session.risk.maxLossSol,
      stopLossPct: session.risk.stopLossPct,
      takeProfitPct: session.risk.takeProfitPct,
      maxSimultaneousPositions: session.risk.maxOpenPositions,
      copyWallets: session.risk.copyWallets,
      copyTradingEnabled: session.risk.copyWallets.length > 0,
    });
  }
  if (patch.customerRules) {
    session.customerRules = clampCustomerRules({ ...session.customerRules, ...patch.customerRules });
    session.risk = syncLegacyRisk(session.customerRules);
  }
  if (patch.setupStep != null) {
    session.setupStep = Math.max(1, Math.min(7, Math.floor(patch.setupStep)));
  }
  session.updatedAt = nowIso();
  session.engine = engineMeta(env);
  return session;
}

/** Sessions currently marked running (paper desk background consumers). */
export function listRunningAlexisSessions(): AlexisSession[] {
  return [...sessionsByUser.values()].filter((s) => s.status === "running");
}

export function listAlexisSessions(): AlexisSession[] {
  return [...sessionsByUser.values()];
}

export function controlAlexisSession(
  userId: string,
  action: "start" | "pause" | "emergency_stop" | "stop",
  env: Record<string, string | undefined>,
  scope: "member" | "owner",
): AlexisSession {
  const session = getOrCreateAlexisSession(userId, scope, env);
  if (action === "start") {
    session.mode = coerceModeToPaperSafe(session.mode === "automated" ? "automated" : session.mode);
    session.status = "running";
  } else if (action === "pause") {
    session.status = "paused";
  } else if (action === "emergency_stop") {
    session.status = "emergency_stop";
    if (!session.customerRules) session.customerRules = { ...DEFAULT_CUSTOMER_RULES };
    session.customerRules = clampCustomerRules({ ...session.customerRules, emergencyStop: true });
  } else {
    session.status = "stopped";
  }
  session.updatedAt = nowIso();
  session.engine = engineMeta(env);
  return session;
}

/**
 * Risk screen before any trade path:
 * Myrmidon orchestration → deterministic customer risk engine → SyNScan/buyGate.
 * Member sessions stay isolated. Live never claimed complete here.
 */
export async function screenAlexisTrade(
  userId: string,
  input: { mint: string; symbol?: string; amountSol?: number; platformId?: string },
  env: Record<string, string | undefined>,
  scope: "member" | "owner",
): Promise<{ session: AlexisSession; allowed: boolean; detail: string }> {
  const session = getOrCreateAlexisSession(userId, scope, env);
  if (!session.customerRules) session.customerRules = { ...DEFAULT_CUSTOMER_RULES };
  if (!session.skippedTrades) session.skippedTrades = [];

  const mint = String(input.mint || "").trim();
  if (!mint || mint.length < 32) {
    return { session, allowed: false, detail: "Provide a Solana mint before Alexis will screen a trade." };
  }
  if (session.status === "emergency_stop" || session.customerRules.emergencyStop) {
    return { session, allowed: false, detail: "Emergency stop is active. Clear it before trading." };
  }
  if (session.status === "stopped" || session.status === "paused") {
    return { session, allowed: false, detail: "Start Alexis before screening or proposing trades." };
  }

  const amount = Number(input.amountSol ?? 0.05);
  const platformId = String(input.platformId || "simulate");

  // Deterministic Hera/security veto — cannot be overridden by prompts or mode.
  const preVeto = enforceSecurityVeto({
    userId,
    mint,
    env,
    rules: session.customerRules,
    walletSol: Math.max(session.customerRules.maxCapitalAllocationSol * 2, amount * 4),
    proposedAmountSol: amount,
    openNotionalSol: Math.max(0, -session.openPnlSol),
    openPositions: session.trades.filter((t) => t.status === "paper" || t.status === "pending_approval").length,
    realizedPnlDaySol: session.realizedPnlSol,
    platformId,
    requireScreen: false,
    liveExecutionRequested: session.mode === "automated",
  });
  if (!preVeto.allowed) {
    const skipped: AlexisTradeRecord = {
      id: randomUUID(),
      at: nowIso(),
      side: "buy",
      mint,
      symbol: input.symbol?.trim() || mint.slice(0, 6),
      amountSol: amount,
      pnlSol: 0,
      mode: session.mode,
      status: "skipped",
      note: `Security veto: ${preVeto.detail}`,
    };
    session.skippedTrades = [skipped, ...session.skippedTrades].slice(0, 100);
    session.lastRiskScreen = { at: nowIso(), mint, passed: false, detail: skipped.note };
    session.updatedAt = nowIso();
    return { session, allowed: false, detail: skipped.note };
  }

  const proposal = proposeTrade({
    userId,
    mint,
    side: "buy",
    amountSol: amount,
    proposedByDivision: "Oracle",
  });
  if (proposal.status === "rejected_duplicate" || proposal.status === "rejected_conflict") {
    const skipped: AlexisTradeRecord = {
      id: proposal.id,
      at: nowIso(),
      side: "buy",
      mint,
      symbol: input.symbol?.trim() || mint.slice(0, 6),
      amountSol: amount,
      pnlSol: 0,
      mode: session.mode,
      status: "skipped",
      note: proposal.reason,
    };
    session.skippedTrades = [skipped, ...session.skippedTrades].slice(0, 100);
    session.updatedAt = nowIso();
    return { session, allowed: false, detail: proposal.reason };
  }

  const market = await measurePaperConditions({ mint, amountSol: amount, env });
  if (!market.ok) {
    const skipped: AlexisTradeRecord = {
      id: randomUUID(),
      at: nowIso(),
      side: "buy",
      mint,
      symbol: input.symbol?.trim() || mint.slice(0, 6),
      amountSol: amount,
      pnlSol: 0,
      mode: session.mode,
      status: "skipped",
      note: `${market.reason} ${market.note}`,
    };
    session.skippedTrades = [skipped, ...session.skippedTrades].slice(0, 100);
    session.lastRiskScreen = { at: nowIso(), mint, passed: false, detail: skipped.note };
    session.updatedAt = nowIso();
    return { session, allowed: false, detail: skipped.note };
  }

  const risk = evaluateTradeRisk({
    rules: session.customerRules,
    walletSol: Math.max(session.customerRules.maxCapitalAllocationSol * 2, amount * 4),
    openNotionalSol: Math.max(0, -session.openPnlSol),
    openPositions: session.trades.filter((t) => t.status === "paper" || t.status === "pending_approval").length,
    realizedPnlDaySol: session.realizedPnlSol,
    realizedPnlWeekSol: session.realizedPnlSol,
    proposedSide: "buy",
    proposedMint: mint,
    proposedAmountSol: amount,
    estimatedSlippageBps: market.slippageBps,
    estimatedNetworkFeeSol: market.networkFeeSol,
    estimatedTradingFeeSol: market.tradingFeeSol,
    estimatedLiquidityUsd: market.liquidityUsd,
    platformId,
    isCopyTrade: false,
  });

  if (!risk.allowed) {
    const skipped: AlexisTradeRecord = {
      id: randomUUID(),
      at: nowIso(),
      side: "buy",
      mint,
      symbol: input.symbol?.trim() || mint.slice(0, 6),
      amountSol: amount,
      pnlSol: 0,
      mode: session.mode,
      status: "skipped",
      note: risk.skippedTradeExplanation || risk.reasons.join(" "),
    };
    session.skippedTrades = [skipped, ...session.skippedTrades].slice(0, 100);
    session.lastRiskScreen = {
      at: nowIso(),
      mint,
      passed: false,
      detail: skipped.note,
    };
    session.updatedAt = nowIso();
    return { session, allowed: false, detail: skipped.note };
  }

  const screening = await assessSwap(mint, fetch, new Date(), env);
  const postVeto = enforceSecurityVeto({
    userId,
    mint,
    env,
    screen: screening,
    requireScreen: true,
    estimatedLiquidityUsd: market.liquidityUsd,
    estimatedSlippageBps: market.slippageBps,
    estimatedNetworkFeeSol: market.networkFeeSol,
    estimatedTradingFeeSol: market.tradingFeeSol,
  });
  const passed = screening.allowed && postVeto.allowed;
  const detail = !postVeto.allowed
    ? `Security veto: ${postVeto.detail}`
    : passed
      ? `SyNScan pipeline cleared this mint for paper/approval (${screening.note})`
      : `SyNScan blocked this mint: ${screening.note}`;

  session.lastRiskScreen = { at: nowIso(), mint, passed, detail };
  session.updatedAt = nowIso();

  if (!passed) {
    const skipped: AlexisTradeRecord = {
      id: randomUUID(),
      at: nowIso(),
      side: "buy",
      mint,
      symbol: input.symbol?.trim() || mint.slice(0, 6),
      amountSol: amount,
      pnlSol: 0,
      mode: session.mode,
      status: "skipped",
      note: detail,
    };
    session.skippedTrades = [skipped, ...session.skippedTrades].slice(0, 100);
    return { session, allowed: false, detail };
  }

  // Olympus: never execute automated live fills — coerce to paper and continue simulation.
  if (session.mode === "automated") {
    session.mode = "paper";
  }

  if (session.customerRules.requireManualApproval && session.mode === "paper") {
    // paper practice still allowed; approval mode remains for wallet sign path
  }

  const trade: AlexisTradeRecord = {
    id: randomUUID(),
    at: nowIso(),
    side: "buy",
    mint,
    symbol: input.symbol?.trim() || mint.slice(0, 6),
    amountSol: amount,
    pnlSol: 0,
    mode: session.mode,
    status: session.mode === "paper" ? "paper" : "pending_approval",
    feesSol: Number((market.networkFeeSol + market.tradingFeeSol).toFixed(6)),
    note:
      session.mode === "paper"
        ? `Paper fill via Titan AI Trading Gateway simulate path. Entry PnL is 0 until an exit price is observed. Estimated fees ${market.networkFeeSol + market.tradingFeeSol} SOL and slippage ${market.slippageBps} bps use measured liquidity. No wallet signature and no private key used. Not a live result.`
        : "Manual approval required. SyNexus never stores seed phrases or private keys. Profits are never guaranteed.",
  };
  if (trade.status === "paper") {
    session.realizedPnlSol = Number((session.realizedPnlSol + trade.pnlSol).toFixed(4));
    session.feesPaidSol = Number((session.feesPaidSol + (trade.feesSol || 0)).toFixed(4));
  }
  session.trades = [trade, ...session.trades].slice(0, 100);
  session.updatedAt = nowIso();
  return { session, allowed: true, detail };
}
