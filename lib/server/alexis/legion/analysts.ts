/**
 * Market analysts of the Myrmidon Legion. Each makes one falsifiable call per closed hour.
 * A buy analyst says "long now". A sell analyst says "leave now". null means it has no data and abstains.
 * Every rule reads bars up to and including i only. Thresholds were written down before the first scoring run.
 * None can place, size or approve an order.
 */
import type { MyrmidonDivision } from "../myrmidon/inventory.js";
import type { Candle } from "../performance/strategies.js";

export const REGIMES = ["bullish", "bearish", "sideways", "volatile", "low-volume"] as const;
export type LegionRegime = (typeof REGIMES)[number];

export type Series = {
  t: number[]; o: number[]; h: number[]; l: number[]; c: number[]; v: number[];
  sma48: number[]; sma200: number[]; sd48: number[]; atr24: number[]; atrMed: number[];
  vol24: number[]; vol168: number[]; hi168: number[]; lo168: number[]; lo72: number[];
  cmf48: number[]; rsi14: number[]; width: number[]; widthMin: number[]; typVol: number[];
};
export type Market = { btcRet168: Map<number, number>; breadth: Map<number, number> };
export type AnalystSide = "buy" | "sell";
export type Analyst = {
  id: string; name: string; division: MyrmidonDivision; side: AnalystSide; reads: string;
  signal: (s: Series, i: number, m: Market) => boolean | null;
};

export const WARMUP = 720;

function rolling(values: number[], n: number): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i]!;
    if (i >= n) sum -= values[i - n]!;
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

/** Highest or lowest of the n bars before i. The current bar is excluded. */
function priorExtreme(values: number[], n: number, max: boolean): number[] {
  const out = new Array<number>(values.length).fill(NaN);
  const queue: number[] = [];
  let head = 0;
  for (let i = 0; i < values.length; i += 1) {
    while (head < queue.length && queue[head]! < i - n) head += 1;
    if (i >= n) out[i] = values[queue[head]!]!;
    while (queue.length > head && (max ? values[queue.at(-1)!]! <= values[i]! : values[queue.at(-1)!]! >= values[i]!)) queue.pop();
    queue.push(i);
  }
  return out;
}

export function buildSeries(bars: readonly Candle[]): Series {
  const t = bars.map((b) => b.t), o = bars.map((b) => b.o), h = bars.map((b) => b.h), l = bars.map((b) => b.l);
  const c = bars.map((b) => b.c), v = bars.map((b) => Number(b.v) || 0);
  const sma48 = rolling(c, 48);
  const sq = rolling(c.map((x) => x * x), 48);
  const sd48 = sq.map((x, i) => Math.sqrt(Math.max(0, x - sma48[i]! ** 2)));
  const tr = c.map((_, i) => (i ? Math.max(h[i]! - l[i]!, Math.abs(h[i]! - c[i - 1]!), Math.abs(l[i]! - c[i - 1]!)) / c[i]! : 0));
  const atr24 = rolling(tr, 24);
  const vol24 = rolling(v, 24);
  const flow = c.map((x, i) => (h[i]! > l[i]! ? ((2 * x - h[i]! - l[i]!) / (h[i]! - l[i]!)) * v[i]! : 0));
  const flow48 = rolling(flow, 48), vol48 = rolling(v, 48);
  const up = rolling(c.map((x, i) => (i ? Math.max(0, x - c[i - 1]!) : 0)), 14);
  const down = rolling(c.map((x, i) => (i ? Math.max(0, c[i - 1]! - x) : 0)), 14);
  const width = sd48.map((x, i) => x / sma48[i]!);
  const clean = width.map((x) => (Number.isFinite(x) ? x : 1e9));
  return {
    t, o, h, l, c, v, sma48, sma200: rolling(c, 200), sd48, atr24, atrMed: rolling(atr24.map((x) => x || 0), 720),
    vol24, vol168: rolling(v, 168), hi168: priorExtreme(h, 168, true), lo168: priorExtreme(l, 168, false), lo72: priorExtreme(l, 72, false),
    cmf48: flow48.map((x, i) => (vol48[i]! > 0 ? x / vol48[i]! : NaN)),
    rsi14: up.map((x, i) => (x + down[i]! > 0 ? (100 * x) / (x + down[i]!) : 50)),
    width, widthMin: priorExtreme(clean, 336, false), typVol: rolling(v, 720),
  };
}

export function buildMarket(all: Record<string, Series>): Market {
  const btcRet168 = new Map<number, number>();
  const btc = all.BTC;
  if (btc) for (let i = 168; i < btc.t.length; i += 1) btcRet168.set(btc.t[i]!, btc.c[i]! / btc.c[i - 168]! - 1);
  const seen = new Map<number, [number, number]>();
  for (const s of Object.values(all)) {
    for (let i = 200; i < s.t.length; i += 1) {
      const row = seen.get(s.t[i]!) ?? [0, 0];
      row[0] += s.c[i]! > s.sma200[i]! ? 1 : 0;
      row[1] += 1;
      seen.set(s.t[i]!, row);
    }
  }
  const breadth = new Map<number, number>();
  for (const [t, [above, n]] of seen) if (n >= 5) breadth.set(t, above / n);
  return { btcRet168, breadth };
}

const ret = (s: Series, i: number, n: number) => s.c[i]! / s.c[i - n]! - 1;
const noise = (s: Series, i: number, n: number) => s.atr24[i]! * Math.sqrt(n);

export function regimeAt(s: Series, i: number): LegionRegime {
  if (s.vol24[i]! < 0.4 * s.typVol[i]!) return "low-volume";
  if (s.atr24[i]! > 1.8 * s.atrMed[i]!) return "volatile";
  const move = ret(s, i, 168);
  const k = 0.5 * noise(s, i, 168);
  if (move > k && s.c[i]! > s.sma200[i]!) return "bullish";
  if (move < -k && s.c[i]! < s.sma200[i]!) return "bearish";
  return "sideways";
}

export const ANALYSTS: readonly Analyst[] = [
  { id: "B01", name: "Momentum", division: "Recon", side: "buy", reads: "24h return against this coin's own volatility", signal: (s, i) => ret(s, i, 24) > 0.8 * noise(s, i, 24) },
  { id: "B02", name: "Breakout", division: "Recon", side: "buy", reads: "close above the prior 7-day high", signal: (s, i) => s.c[i]! > s.hi168[i]! },
  { id: "B03", name: "Trend pullback", division: "Oracle", side: "buy", reads: "14h RSI under 35 inside an uptrend", signal: (s, i) => s.c[i]! > s.sma200[i]! && s.rsi14[i]! < 35 },
  { id: "B04", name: "Mean reversion", division: "Oracle", side: "buy", reads: "price 2.5 deviations under its 48h average", signal: (s, i) => s.c[i]! < s.sma48[i]! - 2.5 * s.sd48[i]! },
  { id: "B05", name: "Volume confirmation", division: "Recon", side: "buy", reads: "rising hour on 3x normal volume", signal: (s, i) => (s.v[i]! ? s.c[i]! > s.o[i]! && s.v[i]! > 3 * s.vol168[i]! : null) },
  { id: "B06", name: "Accumulation", division: "Recon", side: "buy", reads: "48h money flow, a volume proxy and not wallet data", signal: (s, i) => (Number.isFinite(s.cmf48[i]!) ? s.cmf48[i]! > 0.12 : null) },
  { id: "B07", name: "Support bounce", division: "Oracle", side: "buy", reads: "bullish hour within 1 ATR of the 7-day low", signal: (s, i) => s.l[i]! <= s.lo168[i]! * (1 + s.atr24[i]!) && s.c[i]! > s.o[i]! && s.c[i]! > s.lo168[i]! },
  { id: "B08", name: "Trend alignment", division: "Oracle", side: "buy", reads: "price over 48h average over 200h average", signal: (s, i) => s.c[i]! > s.sma48[i]! && s.sma48[i]! > s.sma200[i]! },
  { id: "B09", name: "Squeeze expansion", division: "Recon", side: "buy", reads: "break upward out of the tightest range in 14 days", signal: (s, i) => s.width[i - 6]! <= 1.15 * s.widthMin[i]! && s.c[i]! > s.sma48[i]! + 2 * s.sd48[i]! },
  { id: "B10", name: "Capitulation", division: "Oracle", side: "buy", reads: "24h crash beyond 1.5x noise on heavy volume", signal: (s, i) => ret(s, i, 24) < -1.5 * noise(s, i, 24) && s.vol24[i]! > 1.8 * s.vol168[i]! },
  { id: "B11", name: "Relative strength", division: "Recon", side: "buy", reads: "7-day return at least 8 points over Bitcoin", signal: (s, i, m) => { const b = m.btcRet168.get(s.t[i]!); return b == null ? null : ret(s, i, 168) - b > 0.08; } },
  { id: "B12", name: "Market breadth", division: "Hermes", side: "buy", reads: "share of coins above their 200h average", signal: (s, i, m) => { const b = m.breadth.get(s.t[i]!); return b == null ? null : b >= 0.75; } },
  { id: "B13", name: "Volume authenticity", division: "Sentinel", side: "buy", reads: "price move backed by volume and range together", signal: (s, i) => (s.v[i]! ? s.vol24[i]! > 1.3 * s.vol168[i]! && s.atr24[i]! > 1.1 * s.atrMed[i]! && s.c[i]! > s.sma48[i]! : null) },
  { id: "B14", name: "Reward to risk", division: "Aegis", side: "buy", reads: "room to the 7-day high at least 3x room to the 3-day low", signal: (s, i) => { const risk = s.c[i]! - s.lo72[i]!; return risk > 0.5 * s.atr24[i]! * s.c[i]! && s.hi168[i]! - s.c[i]! >= 3 * risk; } },
  { id: "B15", name: "Monthly trend", division: "Oracle", side: "buy", reads: "30-day return positive beyond noise", signal: (s, i) => ret(s, i, 720) > 0.6 * noise(s, i, 720) },
  { id: "S01", name: "Momentum fade", division: "Spartan", side: "sell", reads: "24h return turns negative beyond noise", signal: (s, i) => ret(s, i, 24) < -0.8 * noise(s, i, 24) },
  { id: "S02", name: "Trend reversal", division: "Spartan", side: "sell", reads: "48h average under 200h average and price under both", signal: (s, i) => s.sma48[i]! < s.sma200[i]! && s.c[i]! < s.sma48[i]! },
  { id: "S03", name: "Selling pressure", division: "Spartan", side: "sell", reads: "48h money flow strongly negative", signal: (s, i) => (Number.isFinite(s.cmf48[i]!) ? s.cmf48[i]! < -0.12 : null) },
  { id: "S04", name: "Distribution", division: "Sentinel", side: "sell", reads: "heavy volume near the high with no progress, a proxy and not wallet data", signal: (s, i) => s.vol24[i]! > 1.6 * s.vol168[i]! && s.c[i]! > 0.96 * s.hi168[i]! && ret(s, i, 24) < 0.2 * noise(s, i, 24) },
  { id: "S05", name: "Peak giveback", division: "Spartan", side: "sell", reads: "fall from the 7-day high larger than 5 ATR", signal: (s, i) => s.c[i]! < s.hi168[i]! * (1 - 5 * s.atr24[i]!) },
  { id: "S06", name: "Volume withdrawal", division: "Sentinel", side: "sell", reads: "24h volume under 40% of the 30-day norm, a proxy for liquidity", signal: (s, i) => s.vol24[i]! < 0.4 * s.typVol[i]! },
  { id: "S07", name: "Emergency drop", division: "Spartan", side: "sell", reads: "6h fall beyond 2x noise", signal: (s, i) => ret(s, i, 6) < -2 * noise(s, i, 6) },
  { id: "S08", name: "Overextension", division: "Spartan", side: "sell", reads: "price 3 deviations over its 48h average", signal: (s, i) => s.c[i]! > s.sma48[i]! + 3 * s.sd48[i]! },
  { id: "S09", name: "Support break", division: "Spartan", side: "sell", reads: "close under the prior 3-day low", signal: (s, i) => s.c[i]! < s.lo72[i]! },
  { id: "S10", name: "Breadth collapse", division: "Hermes", side: "sell", reads: "under a quarter of coins above their 200h average", signal: (s, i, m) => { const b = m.breadth.get(s.t[i]!); return b == null ? null : b <= 0.25; } },
];
