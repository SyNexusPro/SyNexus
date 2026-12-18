/** Offline paired paper test. No sessions, order clients, credentials, or paper-run state. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NET_PROFIT_TRAIL } from "../../lib/server/alexis/division/netProfitTrail.js";
import { ENTRY_HISTORY_HOURS } from "../../lib/server/alexis/performance/entryEvidence.js";
import { evaluateImprovedPaper } from "../../lib/server/alexis/performance/engine.js";
import { computeMarketFeatures } from "../../lib/server/alexis/performance/marketFeatures.js";
import { FEATURE_PARAMS, VALIDATED_RISK_STACK } from "../../lib/server/alexis/performance/riskGuard.js";
import type { AssetId, Candle } from "../../lib/server/alexis/performance/strategies.js";
import { DATA_DIR } from "./labLib.js";

const root = join(DATA_DIR, "..");
const assets: AssetId[] = ["SOL", "BTC", "ETH"];
const initialUsd = 1000;
const iso = (t: number) => new Date(t * 1000).toISOString();
const settings = { ...VALIDATED_RISK_STACK, stopLossPct: NET_PROFIT_TRAIL.stopPct };

function compare(folder: string) {
  const fetchedAt = Date.parse(JSON.parse(readFileSync(join(root, folder, "_manifest.json"), "utf8")).fetchedAt);
  const series = assets.map(asset => {
    const raw = readFileSync(join(root, folder, `${asset}.json`));
    // The last bucket in the old archive was still in progress when fetched.
    const bars = (JSON.parse(raw.toString()) as Candle[]).filter(b => (b.t + 3600) * 1000 <= fetchedAt);
    assert.ok(bars.length > ENTRY_HISTORY_HOURS);
    assert.ok(Number(bars.at(-1)?.v) > 0, "Final valuation requires a printed close");
    for (const [i, b] of bars.entries()) {
      assert.ok(!i || b.t === bars[i - 1]!.t + 3600, `${asset}: hourly gap`);
      assert.ok([b.o, b.h, b.l, b.c].every(x => Number.isFinite(x) && x > 0));
      assert.ok(b.h >= Math.max(b.o, b.c) && b.l <= Math.min(b.o, b.c));
      assert.ok(b.v != null && Number.isFinite(b.v) && b.v >= 0);
    }
    const features = bars.map((_, i) => computeMarketFeatures(bars.slice(Math.max(0, i - 400), i), FEATURE_PARAMS));
    return { asset, bars, features, sha256: createHash("sha256").update(raw).digest("hex") };
  });
  const from = series[0]!.bars[ENTRY_HISTORY_HOURS - 1]!.t;
  const to = series[0]!.bars.at(-1)!.t;
  const runs = (["guard", "measured"] as const).map(arm => {
    const realized = new Float64Array(series[0]!.bars.length);
    const openPnl = new Float64Array(realized.length);
    const byAsset = series.map(({ asset, bars, features, sha256 }) => {
      assert.equal(bars[ENTRY_HISTORY_HOURS - 1]!.t, from);
      assert.equal(bars.at(-1)!.t, to);
      const stats = evaluateImprovedPaper(bars, { ...settings, asset }, {
        tradeFrom: ENTRY_HISTORY_HOURS - 1, learnOnline: false, useConsensus: false,
        deskReplay: arm, featuresAt: i => features[i] ?? null,
      });
      const vetoes: Record<string, number> = {};
      for (const j of stats.journal) {
        if (j.action === "reject") vetoes[j.reason] = (vetoes[j.reason] ?? 0) + 1;
      }
      const book = initialUsd / assets.length;
      let balance = book;
      const exits = stats.trades.map(t => {
        assert.ok(t.netBookChange != null && t.bookFees != null && t.exitDetail);
        // Independently reconstruct fills, both fees, and unrealized hourly exposure.
        const sizeUsd = balance * settings.exposurePct / 100;
        const units = sizeUsd * (1 - settings.feeRate) / t.entryPrice;
        const pnlUsd = units * t.exitPrice * (1 - settings.feeRate) - sizeUsd;
        const feesUsd = (sizeUsd + units * t.exitPrice) * settings.feeRate;
        assert.ok(Math.abs(pnlUsd - book * t.netBookChange) < 1e-8);
        assert.ok(Math.abs(feesUsd - book * t.bookFees) < 1e-8);
        let mark = t.entryPrice;
        for (let i = t.entryIndex; i < t.exitIndex; i++) {
          if (bars[i]!.v) mark = bars[i]!.c;
          openPnl[i] += units * mark - sizeUsd;
        }
        realized[t.exitIndex] += pnlUsd;
        balance += pnlUsd;
        return { ...t, asset, entryHour: iso(bars[t.entryIndex]!.t), exitHour: iso(bars[t.exitIndex]!.t),
          sizeUsd, pnlUsd, feesUsd };
      });
      const netUsd = exits.reduce((sum, e) => sum + e.pnlUsd, 0);
      assert.ok(Math.abs(netUsd - book * stats.returnPct / 100) < 0.001, "Ledger and final balance must agree");
      return { asset, sha256, vetoes, netUsd, closes: exits.length, wins: stats.wins,
        maxDrawdownPct: stats.maxDrawdownPct, exits };
    });
    const trades = byAsset.flatMap(x => x.exits);
    const wins = trades.filter(t => t.pnlUsd > 0), losses = trades.filter(t => t.pnlUsd < 0);
    const gains = wins.reduce((s, t) => s + t.pnlUsd, 0);
    const lost = losses.reduce((s, t) => s - t.pnlUsd, 0);
    let equity = initialUsd, peak = initialUsd, dd = 0, markedPeak = initialUsd, markedDd = 0;
    for (const [i, net] of realized.entries()) {
      equity += net;
      peak = Math.max(peak, equity);
      dd = Math.max(dd, 100 * (peak - equity) / peak);
      const marked = equity + openPnl[i]!;
      markedPeak = Math.max(markedPeak, marked);
      markedDd = Math.max(markedDd, 100 * (markedPeak - marked) / markedPeak);
    }
    assert.ok(Math.abs(equity - initialUsd - gains + lost) < 1e-8);
    const metrics = {
      arm, closes: trades.length, wins: wins.length, losses: losses.length,
      winRatePct: trades.length ? 100 * wins.length / trades.length : null,
      netUsd: trades.length ? gains - lost : null, profitFactor: lost ? gains / lost : null,
      meanWinUsd: wins.length ? gains / wins.length : null, meanLossUsd: losses.length ? -lost / losses.length : null,
      maxHourlyDrawdownPct: trades.length ? markedDd : null,
      maxRealizedDrawdownPct: trades.length ? dd : null, feesUsd: trades.reduce((s, t) => s + t.feesUsd, 0),
      endLiquidations: trades.filter(t => t.exitReason === "end").length,
    };
    console.log(folder, metrics);
    for (const r of byAsset) console.log(r.asset, r.wins, "/", r.closes, "net USD", r.netUsd.toFixed(2));
    return { metrics, byAsset };
  });
  return { folder, firstSignalHour: iso(from), lastHour: iso(to), runs };
}

const samples = [compare("data"), compare("entry-2025")];
assert.ok(samples[1]!.lastHour < samples[0]!.firstSignalHour);
const method = "Coinbase USD hourly. Previously reviewed data and separate earlier-period robustness check, not forward validation. Equal starting balances. Same base signals, stop, net trail, cooldown, fees and slippage. Close signals fill next available open; unfilled entries expire after one hour. Gaps through stops fill at open. All residual holdings liquidated at final close. Hourly drawdown includes open positions marked at last printed close; realized drawdown uses closes only. No historical DEX security or liquidity inference. No promotion.";
writeFileSync(join(root, "ENTRY_STUDY.json"), JSON.stringify({ method, initialUsd, settings, trail: NET_PROFIT_TRAIL, samples }, null, 2));
