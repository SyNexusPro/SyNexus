/**
 * Championship Alexis paper sims on Coinbase hourly candles (OOS, fees, no live).
 * Target: up to 1000 completed round-trips across assets/regimes.
 */
type Candle = { t: number; o: number; h: number; l: number; c: number; v: number };

const FEE = 0.0025;
const SLIP = 0.001;
const STOP = 0.12;
const TP = 0.25;
const RISK = 0.1;

type Trade = {
  symbol: string;
  entryT: number;
  exitT: number;
  ret: number;
  reason: string;
  regime: string;
};

async function fetchCandles(product: string, granularity: 3600, pages: number): Promise<Candle[]> {
  const byTime = new Map<number, Candle>();
  const end = Math.floor(Date.now() / 1000);
  const span = granularity * 280;
  for (let page = 0; page < pages; page += 1) {
    const sliceEnd = end - page * span;
    const sliceStart = sliceEnd - span;
    const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=${granularity}&start=${new Date(sliceStart * 1000).toISOString()}&end=${new Date(sliceEnd * 1000).toISOString()}`;
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw new Error(`${product} HTTP ${response.status}`);
    const rows = (await response.json()) as number[][];
    for (const row of rows) {
      if (!Array.isArray(row) || row.length < 6) continue;
      const t = row[0]!;
      byTime.set(t, { t, o: row[3]!, h: row[2]!, l: row[1]!, c: row[4]!, v: row[5]! });
    }
    await new Promise((r) => setTimeout(r, 220));
  }
  return [...byTime.values()].sort((a, b) => a.t - b.t);
}

function sma(vals: number[], n: number, i: number): number | null {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += vals[k];
  return s / n;
}

function classifyRegime(bars: Candle[], i: number): string {
  const closes = bars.map((b) => b.c);
  const s20 = sma(closes, 20, i);
  const s50 = sma(closes, 50, i);
  if (s20 == null || s50 == null) return "unknown";
  const window = closes.slice(Math.max(0, i - 24), i + 1);
  const mean = window.reduce((a, b) => a + b, 0) / window.length;
  const vol = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length) / mean;
  const trend = (s20 - s50) / s50;
  if (vol > 0.025) return "volatile";
  if (Math.abs(trend) < 0.008) return "sideways";
  if (trend > 0) return "bullish";
  return "bearish";
}

function simulate(symbol: string, bars: Candle[], targetTrades: number): Trade[] {
  const split = Math.floor(bars.length * 0.6);
  const closes = bars.map((b) => b.c);
  const trades: Trade[] = [];
  let i = Math.max(split, 55);
  while (i < bars.length - 3 && trades.length < targetTrades) {
    const s10 = sma(closes, 10, i);
    const s30 = sma(closes, 30, i);
    const prev10 = sma(closes, 10, i - 1);
    const prev30 = sma(closes, 30, i - 1);
    if (s10 == null || s30 == null || prev10 == null || prev30 == null) {
      i++;
      continue;
    }
    const cross = prev10 <= prev30 && s10 > s30;
    const regime = classifyRegime(bars, i);
    // low-liquidity proxy: very thin volume vs median
    if (!cross) {
      i++;
      continue;
    }
    const entry = bars[i + 1].o * (1 + FEE + SLIP);
    const stop = entry * (1 - STOP);
    const take = entry * (1 + TP);
    let exit = entry;
    let exitT = bars[i + 1].t;
    let reason = "timeout";
    let j = i + 1;
    const maxHold = 48;
    for (; j < Math.min(bars.length, i + 1 + maxHold); j++) {
      if (bars[j].l <= stop) {
        exit = stop * (1 - FEE - SLIP);
        reason = "stop";
        exitT = bars[j].t;
        break;
      }
      if (bars[j].h >= take) {
        exit = take * (1 - FEE - SLIP);
        reason = "take";
        exitT = bars[j].t;
        break;
      }
      const e10 = sma(closes, 10, j);
      const e30 = sma(closes, 30, j);
      const p10 = sma(closes, 10, j - 1);
      const p30 = sma(closes, 30, j - 1);
      if (e10 != null && e30 != null && p10 != null && p30 != null && p10 >= p30 && e10 < e30) {
        exit = bars[j].c * (1 - FEE - SLIP);
        reason = "signal_exit";
        exitT = bars[j].t;
        break;
      }
      if (j === Math.min(bars.length, i + 1 + maxHold) - 1) {
        exit = bars[j].c * (1 - FEE - SLIP);
        reason = "timeout";
        exitT = bars[j].t;
      }
    }
    trades.push({
      symbol,
      entryT: bars[i + 1].t * 1000,
      exitT: exitT * 1000,
      ret: (exit - entry) / entry,
      reason,
      regime,
    });
    i = Math.max(j + 1, i + 2);
  }
  return trades;
}

function metrics(all: Trade[]) {
  const wins = all.filter((t) => t.ret > 0).length;
  let equity = 1;
  let peak = 1;
  let maxDd = 0;
  for (const t of all) {
    equity *= 1 + t.ret * RISK;
    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, (peak - equity) / peak);
  }
  const grossWin = all.filter((t) => t.ret > 0).reduce((a, t) => a + t.ret, 0);
  const grossLoss = Math.abs(all.filter((t) => t.ret <= 0).reduce((a, t) => a + t.ret, 0));
  const pf = grossLoss === 0 ? null : grossWin / grossLoss;
  const avg = all.length ? all.reduce((a, t) => a + t.ret, 0) / all.length : 0;
  const variance = all.length > 1 ? all.reduce((a, t) => a + (t.ret - avg) ** 2, 0) / (all.length - 1) : 0;
  return {
    winRate: all.length ? (100 * wins) / all.length : 0,
    netReturnPctAfterFees: (equity - 1) * 100,
    maxDrawdownPct: maxDd * 100,
    profitFactor: pf == null ? null : Number(pf.toFixed(4)),
    riskAdjustedSharpeLike: variance > 0 ? Number((avg / Math.sqrt(variance)).toFixed(4)) : null,
    endingEquity: equity,
    byRegime: Object.fromEntries(
      ["bullish", "bearish", "sideways", "volatile", "unknown"].map((r) => {
        const subset = all.filter((t) => t.regime === r);
        const w = subset.filter((t) => t.ret > 0).length;
        return [r, { trades: subset.length, winRate: subset.length ? (100 * w) / subset.length : 0 }];
      }),
    ),
    exits: Object.fromEntries(
      ["stop", "take", "signal_exit", "timeout"].map((r) => [r, all.filter((t) => t.reason === r).length]),
    ),
  };
}

async function main() {
  const products = ["SOL-USD", "BTC-USD", "ETH-USD", "BNB-USD", "AVAX-USD"];
  const all: Trade[] = [];
  const perSymbol: Record<string, unknown> = {};
  for (const product of products) {
    try {
      const bars = await fetchCandles(product, 3600, 18);
      const need = Math.max(0, 1000 - all.length);
      const share = Math.ceil(need / Math.max(1, products.length - products.indexOf(product)));
      const trades = simulate(product, bars, Math.min(share, need || 200));
      const m = metrics(trades);
      perSymbol[product] = { bars: bars.length, trades: trades.length, ...m };
      all.push(...trades);
      if (all.length >= 1000) break;
    } catch (e) {
      perSymbol[product] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
  // If still short, continue harvesting remaining capacity without fabricating
  if (all.length < 1000) {
    for (const product of products) {
      if (all.length >= 1000) break;
      try {
        const bars = await fetchCandles(product, 3600, 24);
        const more = simulate(product, bars, 1000 - all.length);
        // dedupe by entryT+symbol
        const seen = new Set(all.map((t) => `${t.symbol}:${t.entryT}`));
        for (const t of more) {
          const k = `${t.symbol}:${t.entryT}`;
          if (seen.has(k)) continue;
          all.push(t);
          seen.add(k);
          if (all.length >= 1000) break;
        }
      } catch {
        /* keep shortfall honest */
      }
    }
  }

  const out = {
    generatedAt: new Date().toISOString(),
    liveTrading: false,
    hardOffAssumed: true,
    methodology:
      "Coinbase 1h candles; OOS last 40% only; next-open entry; fee 0.25% + slip 0.10% each side; 12% stop / 25% TP; 10% equity sizing; no look-ahead; no parameter fitting",
    requestedSimulations: 1000,
    completedSimulations: all.length,
    untestedShortfall: Math.max(0, 1000 - all.length),
    aggregate: metrics(all),
    perSymbol,
    note: "Paper/historical only. Shortfall is UNTESTED.",
  };
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
