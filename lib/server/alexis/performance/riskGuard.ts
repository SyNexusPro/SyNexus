/**
 * Alexis paper risk guard. Paper only: it can only BLOCK an entry or ADD an exit reason.
 * It never opens, sizes, signs or submits anything, and it never delays an emergency exit.
 *
 * The entry rules and trend exit are the stack selected by scripts/alexis-risk-opt/study.ts on
 * real hourly candles using dev/validation data only, then reported once on a held-out period
 * (docs/testing-reports/alexis-risk-opt-20261216). Entry decisions replay the SAME engine the
 * study used, so there is no second copy of the rules to drift.
 *
 * Honest status: on the held-out period the stack lowered losses and drawdown and raised win rate,
 * but net return stayed negative in a market where every asset fell 30-58%. It is a
 * risk-reduction candidate under paper evaluation, not a proven profit source.
 */
import { evaluateImprovedPaper } from "./engine.js";
import { computeMarketFeatures } from "./marketFeatures.js";
import { entryEvidence, type EntryEvidence } from "./entryEvidence.js";
import type { AssetStrategy, Candle } from "./strategies.js";

export const RISK_GUARD_ENV = "ALEXIS_RISK_GUARD";

/** Coinbase Exchange public products used for the validated hourly series (no key needed). */
export const GUARD_PRODUCTS: Readonly<Record<string, string>> = {
  SOL: "SOL-USD",
  ETH: "ETH-USD",
  BTC: "BTC-USD",
};

export const VALIDATED_RISK_STACK: AssetStrategy = {
  asset: "SOL",
  exposurePct: 25,
  stopLossPct: 12,
  takeProfitPct: 1_000_000_000, // no upside cap
  feeRate: 0.0025,
  slippageRate: 0.001,
  fastWindow: 14,
  trendWindow: 48,
  momentumWindow: 8,
  minMomentumPct: 0.01,
  atrWindow: 14,
  maxAtrPct: 1,
  minAtrPct: 0,
  volumeWindow: 24,
  minVolumeRatio: 1,
  confirmExitBars: 3,
  atrTrailMult: 0,
  partialTakeProfitPct: 0,
  higherTfBars: 0,
  minHoldBars: 0,
  minEdgeMultiple: 3,
  allowSidewaysEntries: true,
  allowBearEntries: false,
  allowVolatileEntries: true,
  version: "risk-guard-v1-stack-cooldown-72",
  intrabarExits: true,
  edgeAtrMult: 3,
  legacyGivebackPct: 10,
  cooldownBars: 72,
};

/**
 * Adjusted paper risk stack (isolated experimental preset — not live trading):
 * 1. Volatility-adjusted ATR stop clamped 4%-6% + dynamic breakeven ratchet at +2.5% net (+0.2% net floor)
 * 2. Earlier net-profit trail arming at +4% net, retaining 65% of peak open net profit (no upside cap)
 * 3. Regime & confluence entry filter (bull-only, 4x higher-TF trend, min ATR 0.8%, volume >= 1.2x, 4x edge)
 * 4. Fixed-fractional (0.8% risk/trade) + volatility-targeted sizing (5%-30%, strictly <= 50% Aegis hard cap)
 */
export const ADJUSTED_PAPER_RISK_STACK: AssetStrategy = {
  ...VALIDATED_RISK_STACK,
  exposurePct: 30,
  stopLossPct: 6,
  volStopAtrMult: 2.2,
  volStopMinPct: 4,
  volStopMaxPct: 6,
  breakevenArmPct: 2.5,
  breakevenFloorPct: 0.2,
  netTrailArmPct: 4,
  netTrailRetain: 0.65,
  allowSidewaysEntries: false,
  allowVolatileEntries: false,
  higherTfBars: 4,
  minAtrPct: 0.008,
  maxAtrPct: 0.06,
  minVolumeRatio: 1.2,
  minMomentumPct: 0.015,
  minEdgeMultiple: 4,
  confirmExitBars: 4,
  disableTrendExit: false,
  cooldownBars: 48,
  riskPerTradePct: 0.8,
  targetVolAtrPct: 0.016,
  minExposurePct: 5,
  version: "risk-guard-v2-dynamic-stop-vol-sized",
};

export const FEATURE_PARAMS = { fastWindow: 14, trendWindow: 48, momentumWindow: 8, atrWindow: 14, volumeWindow: 24, higherTfBars: 0 };

export function riskGuardEnabled(env: Record<string, string | undefined> = process.env): boolean {
  const v = (env[RISK_GUARD_ENV] || "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on";
}

export function roundTripCostPct(strategy: AssetStrategy = VALIDATED_RISK_STACK): number {
  return (strategy.feeRate + strategy.slippageRate) * 2 * 100;
}

export type GuardRegime = "bullish" | "bearish" | "sideways" | "volatile";

/** Regime label from the per-asset, volatility-relative classifier (v2). Used for labeling and learning. */
export function classifyRegime(candles: Candle[]): GuardRegime | null {
  const f = computeMarketFeatures(candles.slice(-400), { ...FEATURE_PARAMS, regimeMode: "v2", regimeTrendK: 0.6, regimeVolRank: 0.9 } as never);
  if (!f) return null;
  return f.regime === "bull" ? "bullish" : f.regime === "bear" ? "bearish" : f.regime === "volatile" ? "volatile" : "sideways";
}

export type EntryDecision = {
  allow: boolean;
  reason: string;
  regime: GuardRegime | null;
  atrPct: number | null;
  expectedMovePct: number | null;
  roundTripCostPct: number;
  /** Volatility context for this asset (ATR% of price). The validated stop stays 12%; ATR is reported, not used to tighten. */
  barsUsed: number;
  evidence?: EntryEvidence;
};

/**
 * Would the validated stack open a position on the last CLOSED bar? Replays the study engine on the
 * recent window and reads the final bar's decision. Fails closed: too little data blocks the entry.
 */
export function entryDecision(
  candles: Candle[],
  strategy: AssetStrategy = VALIDATED_RISK_STACK,
  measuredAtSec?: number,
): EntryDecision {
  const cost = roundTripCostPct(strategy);
  const base = { roundTripCostPct: cost, barsUsed: candles.length } as const;
  if (candles.length < 160) {
    return { ...base, allow: false, reason: `insufficient_candles_${candles.length}`, regime: null, atrPct: null, expectedMovePct: null };
  }
  const window = candles.slice(-500);
  const last = window.length - 1;
  const features = computeMarketFeatures(window.slice(0, last), FEATURE_PARAMS);
  const atrPct = features?.atrPct ?? null;
  const expectedMovePct = atrPct != null ? atrPct * 100 * (strategy.edgeAtrMult ?? 3) : null;
  const regime = classifyRegime(window.slice(0, last));
  // Strategy state must not depend on the window start: tradeFrom=last means the engine is flat and
  // evaluates only the final bar's entry rules (desk-level cooldown is applied separately).
  const stats = evaluateImprovedPaper(window, { ...strategy, cooldownBars: 0 }, {
    useConsensus: false, learnOnline: false, tradeFrom: last,
  });
  const finalAction = stats.journal.filter((j) => j.barIndex === last).map((j) => j.action + ":" + j.reason);
  const entered = stats.journal.some((j) => j.barIndex === last && j.action === "enter");
  if (entered) {
    if (measuredAtSec != null) {
      const evidence = entryEvidence(window, strategy, measuredAtSec);
      return { ...base, allow: evidence.allow, reason: evidence.allow ? evidence.reason : `blocked:${evidence.reason}`,
        regime, atrPct, expectedMovePct, evidence };
    }
    return { ...base, allow: true, reason: "validated_stack_entry", regime, atrPct, expectedMovePct };
  }
  const rejection = stats.journal.find((j) => j.barIndex === last && j.action === "reject");
  const why = rejection?.reason ?? (finalAction[0] || "no_entry_signal");
  return { ...base, allow: false, reason: `blocked:${why}`, regime, atrPct, expectedMovePct };
}

export type TrendExitDecision = { exit: boolean; reason: string };

/** Trend exit used by the validated stack: more than `confirmExitBars` consecutive closes below the fast SMA. */
export function trendExitDecision(candles: Candle[], strategy: AssetStrategy = VALIDATED_RISK_STACK): TrendExitDecision {
  const need = strategy.confirmExitBars + 1;
  if (candles.length < 120) return { exit: false, reason: "insufficient_candles" };
  let streak = 0;
  for (let k = need - 1; k >= 0; k -= 1) {
    const idx = candles.length - 1 - k;
    const f = computeMarketFeatures(candles.slice(Math.max(0, idx - 400), idx), {
      ...FEATURE_PARAMS, fastWindow: strategy.fastWindow, trendWindow: strategy.trendWindow,
    });
    const price = candles[idx]!.c;
    if (f?.smaFast != null && price < f.smaFast) streak += 1;
    else streak = 0;
  }
  return streak >= need
    ? { exit: true, reason: `trend exit: ${need} consecutive hourly closes below the ${strategy.fastWindow}-bar fast SMA` }
    : { exit: false, reason: "trend intact" };
}

// ---- Anti-churn: entries wait after an exit; exits never wait --------------------------------------------
const lastExitAtMs = new Map<string, number>();

export function noteGuardExit(asset: string, atMs: number = Date.now()): void {
  lastExitAtMs.set(asset, atMs);
}

export function cooldownRemainingMs(asset: string, strategy: AssetStrategy = VALIDATED_RISK_STACK, nowMs: number = Date.now()): number {
  const last = lastExitAtMs.get(asset);
  if (last == null) return 0;
  return Math.max(0, last + (strategy.cooldownBars ?? 0) * 3_600_000 - nowMs);
}

export function guardExitTimes(): Record<string, number> {
  return Object.fromEntries(lastExitAtMs);
}

export function resetRiskGuardForTests(): void {
  lastExitAtMs.clear();
  candleCache.clear();
}

// ---- Candle source (public, read-only) -------------------------------------------------------------------
const candleCache = new Map<string, { at: number; candles: Candle[] }>();
const CANDLE_TTL_MS = 5 * 60_000;

export async function fetchHourlyCandles(
  asset: string,
  fetchImpl: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<Candle[] | null> {
  const product = GUARD_PRODUCTS[asset];
  if (!product) return null;
  const cached = candleCache.get(asset);
  if (cached && nowMs - cached.at < CANDLE_TTL_MS) return cached.candles;
  const G = 3600;
  const endSec = Math.floor(nowMs / 1000);
  const byT = new Map<number, Candle>();
  try {
    for (let page = 0; page < 2; page += 1) {
      const end = endSec - page * G * 280;
      const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${G}&start=${new Date((end - G * 280) * 1000).toISOString()}&end=${new Date(end * 1000).toISOString()}`;
      const res = await fetchImpl(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15_000) });
      if (!res.ok) return cached?.candles ?? null;
      const rows = (await res.json()) as unknown;
      if (!Array.isArray(rows)) return cached?.candles ?? null;
      for (const row of rows) {
        if (!Array.isArray(row) || row.length < 6) continue;
        byT.set(Number(row[0]), { t: Number(row[0]), o: Number(row[3]), h: Number(row[2]), l: Number(row[1]), c: Number(row[4]), v: Number(row[5]) });
      }
    }
  } catch {
    return cached?.candles ?? null;
  }
  // Closed bars only: the bar still forming has no final close.
  const currentHour = Math.floor(endSec / G) * G;
  const candles = [...byT.values()].filter((c) => c.t < currentHour && [c.o, c.h, c.l, c.c].every(Number.isFinite)).sort((a, b) => a.t - b.t);
  candleCache.set(asset, { at: nowMs, candles });
  return candles;
}
