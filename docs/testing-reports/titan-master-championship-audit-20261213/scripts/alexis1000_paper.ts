/**
 * Championship Alexis paper sims — historical OOS, fees+slippage, no live trading.
 */
type Bar = { t: number; o: number; h: number; l: number; c: number };

const FEE = 0.0025;
const SLIP = 0.001;
const STOP = 0.12;
const TP = 0.25;
const RISK = 0.1;

type Trade = {
  symbol: string;
  entryT: number;
  exitT: number;
  side: "long";
  entry: number;
  exit: number;
  ret: number;
  reason: string;
  regime: string;
};

async function yahooDaily(symbol: string, days = 1200): Promise<Bar[]> {
  const period2 = Math.floor(Date.now() / 1000);
  const period1 = period2 - days * 86400;
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${period1}&period2=${period2}&interval=1d`;
  const res = await fetch(url, { headers: { "User-Agent": "SyNexusChampionshipAudit/1.0" } });
  if (!res.ok) throw new Error(`yahoo ${symbol} ${res.status}`);
  const json = await res.json();
  const r = json?.chart?.result?.[0];
  const ts: number[] = r?.timestamp || [];
  const q = r?.indicators?.quote?.[0] || {};
  const bars: Bar[] = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    if ([o, h, l, c].some((x) => x == null || !Number.isFinite(x))) continue;
    bars.push({ t: ts[i] * 1000, o, h, l, c });
  }
  return bars;
}

function sma(vals: number[], n: number, i: number): number | null {
  if (i + 1 < n) return null;
  let s = 0;
  for (let k = i - n + 1; k <= i; k++) s += vals[k];
  return s / n;
}

function classifyRegime(bars: Bar[], i: number): string {
  const closes = bars.map((b) => b.c);
  const s20 = sma(closes, 20, i);
  const s50 = sma(closes, 50, i);
  if (s20 == null || s50 == null) return "unknown";
  const window = closes.slice(Math.max(0, i - 20), i + 1);
  const mean = window.reduce((a, b) => a + b, 0) / window.length;
  const vol = Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length) / mean;
  const trend = (s20 - s50) / s50;
  if (vol > 0.04) return "volatile";
  if (Math.abs(trend) < 0.01) return "sideways";
  if (trend > 0) return "bullish";
  return "bearish";
}

function simulate(symbol: string, bars: Bar[], targetTrades: number): { trades: Trade[]; metrics: Record<string, unknown> } {
  const split = Math.floor(bars.length * 0.6);
  const closes = bars.map((b) => b.c);
  const trades: Trade[] = [];
  let equity = 1;
  let peak = 1;
  let maxDd = 0;
  let i = Math.max(split, 55);
  while (i < bars.length - 2 && trades.length < targetTrades) {
    const s10 = sma(closes, 10, i);
    const s30 = sma(closes, 30, i);
    if (s10 == null || s30 == null) {
      i++;
      continue;
    }
    const prev10 = sma(closes, 10, i - 1);
    const prev30 = sma(closes, 30, i - 1);
    const cross = prev10 != null && prev30 != null && prev10 <= prev30 && s10 > s30;
    const regime = classifyRegime(bars, i);
    const rangePct = (bars[i].h - bars[i].l) / bars[i].c;
    if (regime === "sideways" && rangePct < 0.005) {
      i++;
      continue;
    }
    if (!cross) {
      i++;
      continue;
    }

    const entryRaw = bars[i + 1].o;
    const entry = entryRaw * (1 + FEE + SLIP);
    const stop = entry * (1 - STOP);
    const take = entry * (1 + TP);
    let exit = entry;
    let exitT = bars[i + 1].t;
    let reason = "timeout";
    let j = i + 1;
    const maxHold = 20;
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
    const ret = (exit - entry) / entry;
    equity *= 1 + ret * RISK;
    peak = Math.max(peak, equity);
    maxDd = Math.max(maxDd, (peak - equity) / peak);
    trades.push({ symbol, entryT: bars[i + 1].t, exitT, side: "long", entry, exit, ret, reason, regime });
    i = Math.max(j + 1, i + 2);
  }
  const wins = trades.filter((t) => t.ret > 0).length;
  const grossWin = trades.filter((t) => t.ret > 0).reduce((a, t) => a + t.ret, 0);
  const grossLoss = Math.abs(trades.filter((t) => t.ret <= 0).reduce((a, t) => a + t.ret, 0));
  const pf = grossLoss === 0 ? (grossWin > 0 ? Infinity : 0) : grossWin / grossLoss;
  const avg = trades.length ? trades.reduce((a, t) => a + t.ret, 0) / trades.length : 0;
  const variance = trades.length > 1 ? trades.reduce((a, t) => a + (t.ret - avg) ** 2, 0) / (trades.length - 1) : 0;
  return {
    trades,
    metrics: {
      trades: trades.length,
      wins,
      winRate: trades.length ? (100 * wins) / trades.length : 0,
      netReturnPct: (equity - 1) * 100,
      maxDrawdownPct: maxDd * 100,
      profitFactor: pf === Infinity ? null : Number(pf.toFixed(4)),
      riskAdjustedSharpeLike: Number((variance > 0 ? avg / Math.sqrt(variance) : 0).toFixed(4)),
      endingEquity: equity,
    },
  };
}

async function main() {
  const symbols = ["SOL-USD", "BTC-USD", "ETH-USD", "BNB-USD", "AVAX-USD"];
  const per = Math.ceil(1000 / symbols.length);
  const all: Trade[] = [];
  const perSymbol: Record<string, unknown> = {};
  for (const sym of symbols) {
    try {
      const bars = await yahooDaily(sym, 1200);
      const { trades, metrics } = simulate(sym, bars, per);
      perSymbol[sym] = { bars: bars.length, ...metrics };
      all.push(...trades);
    } catch (e) {
      perSymbol[sym] = { error: e instanceof Error ? e.message : String(e) };
    }
  }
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
  const out = {
    generatedAt: new Date().toISOString(),
    liveTrading: false,
    hardOffAssumed: true,
    methodology:
      "OOS last 40% bars only; next-open entry; fees 0.25% + slip 0.10% each side; 12% stop / 25% TP; 10% equity sizing; no parameter fitting",
    requestedSimulations: 1000,
    completedSimulations: all.length,
    untestedShortfall: Math.max(0, 1000 - all.length),
    aggregate: {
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
    },
    perSymbol,
    note: "Paper/historical only. Shortfall is UNTESTED. Not a live trading result.",
  };
  console.log(JSON.stringify(out, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
