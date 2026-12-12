/**
 * Independent paper evaluation for Alexis risk controls.
 * Original benchmark files are not modified. No live trading.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluatePaperRisk } from "../../lib/server/alexis/paperRisk.ts";
import { liveExecutionPermitted } from "../../lib/server/alexis/liveLockdown.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs/testing-reports/titan-remediation-20261211");

function originalLosingPath(prices: number[]) {
  let cash = 1;
  let units = 0;
  let entryCost = 0;
  let trades = 0;
  const fee = 0.0025;
  const slip = 0.001;
  const log: Array<Record<string, number | string>> = [];
  for (let i = 30; i < prices.length; i += 1) {
    const past = prices.slice(0, i);
    const sma = past.slice(-15).reduce((sum, value) => sum + value, 0) / 15;
    const price = prices[i];
    if (units === 0 && price < sma * 0.985 && cash > 0) {
      const fill = price * (1 + slip);
      units = (cash * (1 - fee)) / fill;
      entryCost = cash;
      cash = 0;
      log.push({ i, action: "enter", price, sma: Number(sma.toFixed(4)), cash });
    } else if (units > 0 && (price > sma * 1.01 || i === prices.length - 1)) {
      const fill = price * (1 - slip);
      cash = units * fill * (1 - fee);
      trades += 1;
      log.push({ i, action: i === prices.length - 1 ? "exit-end" : "exit", price, sma: Number(sma.toFixed(4)), cash: Number(cash.toFixed(6)), entryCost });
      units = 0;
    }
  }
  return { trades, ending: cash + units * (prices.at(-1) ?? 0), log };
}

async function series(days: number) {
  const response = await fetch(`https://api.coingecko.com/api/v3/coins/solana/market_chart?vs_currency=usd&days=${days}&interval=daily`, {
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) return { ok: false as const, status: response.status, prices: [] as number[] };
  const body = (await response.json()) as { prices?: Array<[number, number]> };
  const prices = (body.prices ?? []).map((row) => row[1]).filter((value) => Number.isFinite(value) && value > 0);
  return { ok: prices.length >= 60, status: response.status, prices };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const ninety = await series(90);
  const independent = await series(180);
  if (!ninety.ok || !independent.ok) {
    const report = { ok: false, ninety: ninety.status, independent: independent.status };
    writeFileSync(join(OUT, "ALEXIS_PAPER_RISK.json"), JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report));
    return;
  }
  const split90 = Math.floor(ninety.prices.length * 0.7);
  const diagnosis = originalLosingPath(ninety.prices.slice(0, split90));
  const split180 = Math.floor(independent.prices.length * 0.7);
  const report = {
    generatedAt: new Date().toISOString(),
    liveExecutionPermitted: liveExecutionPermitted(),
    diagnosis: {
      series: "90-day SOL/USD in-sample window used by the previous paper path",
      points: ninety.prices.length,
      first: ninety.prices[0],
      last: ninety.prices.at(-1),
      inSampleFirst: ninety.prices[0],
      inSampleLast: ninety.prices[split90 - 1],
      originalPath: diagnosis,
      cause:
        "The previous path bought the full paper balance when price was below the 15-day average, then held through the decline until price recovered above that average or the window ended. On this falling series that full-size mean-reversion entry produced the measured loss.",
    },
    riskManaged: {
      ninetyInSample: evaluatePaperRisk(ninety.prices.slice(0, split90)),
      ninetyOutOfSample: evaluatePaperRisk(ninety.prices.slice(split90)),
      independent180InSample: evaluatePaperRisk(independent.prices.slice(0, split180)),
      independent180OutOfSample: evaluatePaperRisk(independent.prices.slice(split180)),
      independent180Full: evaluatePaperRisk(independent.prices),
      rules: "10% exposure, 12% stop, 25% take profit, 0.25% fee, 0.10% slippage, entry only above both averages. Parameters were taken from existing customer risk defaults, not fitted to these results.",
    },
    independentSeries: {
      points: independent.prices.length,
      first: independent.prices[0],
      last: independent.prices.at(-1),
    },
    liveTradingExecuted: false,
  };
  writeFileSync(join(OUT, "ALEXIS_PAPER_RISK.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "paper evaluation failed");
  process.exit(1);
});
