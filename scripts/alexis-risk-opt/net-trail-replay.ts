/** Fixed-entry sensitivity test on the already-seen sample, not a fresh validation. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { netTrailReason } from "../../lib/server/alexis/division/netProfitTrail.js";
import type { EngineTrade } from "../../lib/server/alexis/performance/engine.js";
import type { Candle } from "../../lib/server/alexis/performance/strategies.js";
import { ASSETS, DATA_DIR, type Sym } from "./labLib.js";

const dir = join(DATA_DIR, "..");
const read = (name: string) => JSON.parse(readFileSync(join(dir, name), "utf8"));
const trades: (EngineTrade & { asset: string })[] = read("HOLDOUT_TRADE_EXITS.json");
const { feeRate: fee, slippageRate: slip, exposurePct } = read("STUDY_RESULTS.json").selected.strategy;
const candles = new Map<string, Candle[]>(ASSETS.map(sym => [sym, read(`data/${sym}.json`)]));
const iso = (t: number) => new Date(t * 1000).toISOString();
const initial = 1000;

function replay(trail: boolean) {
  // Independent equal starting balances. Do not recycle an early exit into an invented new entry.
  const wallets = new Map<string, number>(ASSETS.map(sym => [sym, initial / ASSETS.length]));
  const results = trades.map(t => {
    const bars = candles.get(t.asset)!;
    if (Math.abs(bars[t.entryIndex]!.c * (1 + slip) / t.entryPrice - 1) > 1e-6) throw Error("Entry data mismatch");
    const notional = wallets.get(t.asset)! * exposurePct / 100;
    const units = notional * (1 - fee) / t.entryPrice;
    const net = (fill: number) => units * fill * (1 - fee) - notional;
    if (Math.abs(net(t.exitPrice) * 100 / notional - t.pnlPct) > 0.000051) throw Error("Original PnL mismatch");
    let peak = 0, exit = t.exitIndex, fill = t.exitPrice, reason = t.exitDetail ?? t.exitReason;
    let earlier = false;
    for (let i = t.entryIndex + 1; trail && i < t.exitIndex; i++) {
      const gain = net(bars[i]!.c * (1 - slip)) * 100 / notional;
      peak = Math.max(peak, gain);
      const trigger = netTrailReason(peak, gain);
      if (!trigger) continue;
      exit = i + 1;
      fill = bars[exit]!.o * (1 - slip);
      reason = `${trigger} Next hourly open.`;
      earlier = true;
      break;
    }
    const pnl = net(fill);
    wallets.set(t.asset, wallets.get(t.asset)! + pnl);
    return {
      asset: t.asset, entryBar: iso(bars[t.entryIndex]!.t), exitBar: iso(bars[exit]!.t),
      earlier, reason, notional, fill, pnl, netPct: pnl * 100 / notional, fees: fee * (notional + units * fill),
    };
  }).sort((a, b) => a.exitBar.localeCompare(b.exitBar));

  function metrics(rows: typeof results, start: number) {
    let value = start, peak = start, dd = 0;
    // Aggregate all closes in the same hour before measuring closed-equity drawdown.
    const hours = new Map<string, number>();
    for (const r of rows) hours.set(r.exitBar, (hours.get(r.exitBar) ?? 0) + r.pnl);
    for (const pnl of hours.values()) {
      value += pnl;
      peak = Math.max(peak, value);
      dd = Math.max(dd, (peak - value) / peak * 100);
    }
    const wins = rows.filter(r => r.pnl > 0), losses = rows.filter(r => r.pnl < 0);
    const gross = wins.reduce((sum, r) => sum + r.pnl, 0);
    const loss = losses.reduce((sum, r) => sum - r.pnl, 0);
    return {
      closes: rows.length, wins: wins.length, losses: losses.length, changed: rows.filter(r => r.earlier).length,
      winRatePct: rows.length ? wins.length / rows.length * 100 : null, netUsd: value - start,
      realizedDrawdownPct: dd, profitFactor: loss ? gross / loss : null,
      meanWinUsd: wins.length ? gross / wins.length : null, meanLossUsd: losses.length ? -loss / losses.length : null,
      feesUsd: rows.reduce((sum, r) => sum + r.fees, 0),
    };
  }
  const byAsset = Object.fromEntries(ASSETS.map((sym: Sym) =>
    [sym, metrics(results.filter(r => r.asset === sym), initial / ASSETS.length)]));
  return { total: metrics(results, initial), byAsset, results };
}

const original = replay(false), adjusted = replay(true);
const report = {
  method: "Previously inspected hourly Coinbase sample. Same entries, original exits unless the 5/60 trail triggers earlier. Next open, per-side costs, no reinvestment until the next original entry. Not a fresh test of the 8% stop. Drawdown uses hourly closed equity only.",
  initial, exposurePct, fee, slip, original, adjusted,
};
writeFileSync(join(dir, "NET_TRAIL_REPLAY.json"), JSON.stringify(report, null, 2));
console.log({ original: original.total, adjusted: adjusted.total,
  first: adjusted.results.map(r => r.entryBar).sort()[0], last: adjusted.results.at(-1)?.exitBar });
for (const [sym, r] of Object.entries(adjusted.byAsset)) console.log(sym, r.closes, r.wins, r.netUsd.toFixed(2), r.changed);
