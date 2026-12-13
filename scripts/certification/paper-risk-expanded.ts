/**
 * Expanded paper-only validation for Alexis.
 * Does not modify original benchmark files or the earlier paper-risk report.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluatePaperRisk, PAPER_RISK_RULES } from "../../lib/server/alexis/paperRisk.ts";
import { liveExecutionPermitted } from "../../lib/server/alexis/liveLockdown.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs/testing-reports/titan-release-20261211");

function loadEnv(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

async function series(id: string, days: number, key: string) {
  const headers: Record<string, string> = { accept: "application/json" };
  if (key) headers["x-cg-demo-api-key"] = key;
  const response = await fetch(
    `https://api.coingecko.com/api/v3/coins/${id}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
    { headers, signal: AbortSignal.timeout(20_000) },
  );
  if (!response.ok) return { ok: false as const, status: response.status, prices: [] as number[] };
  const body = (await response.json()) as { prices?: Array<[number, number]> };
  const prices = (body.prices ?? []).map((row) => row[1]).filter((value) => Number.isFinite(value) && value > 0);
  return { ok: prices.length >= 60, status: response.status, prices };
}

function windowStats(prices: number[], rules = PAPER_RISK_RULES) {
  const split = Math.floor(prices.length * 0.7);
  const first = prices[0];
  const last = prices.at(-1) ?? first;
  const changePct = first ? Number((((last - first) / first) * 100).toFixed(2)) : null;
  return {
    points: prices.length,
    changePct,
    condition: changePct == null ? "unknown" : changePct <= -10 ? "falling" : changePct >= 10 ? "rising" : "sideways",
    inSample: evaluatePaperRisk(prices.slice(0, split), rules),
    outOfSample: evaluatePaperRisk(prices.slice(split), rules),
    full: evaluatePaperRisk(prices, rules),
  };
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const key = loadEnv().COINGECKO_API_KEY || "";
  const cases = [
    { id: "solana", days: 365 },
    { id: "solana", days: 30 },
    { id: "bitcoin", days: 180 },
    { id: "ethereum", days: 180 },
    { id: "bitcoin", days: 365 },
    { id: "ethereum", days: 90 },
  ];
  const results: Record<string, unknown> = {};
  for (const item of cases) {
    const data = await series(item.id, item.days, key);
    const name = `${item.id}_${item.days}d`;
    if (!data.ok) {
      results[name] = { ok: false, status: data.status };
      continue;
    }
    results[name] = {
      ok: true,
      status: data.status,
      ...windowStats(data.prices),
      stress: windowStats(data.prices, { ...PAPER_RISK_RULES, feeRate: 0.003, slippageRate: 0.005 }),
    };
  }
  const report = {
    generatedAt: new Date().toISOString(),
    liveExecutionPermitted: liveExecutionPermitted(),
    liveTradingExecuted: false,
    rules: "Existing paper defaults: 10% exposure, 12% stop, 25% take profit, 0.25% fee, 0.10% slippage. Stress case uses 0.30% fee and 0.50% slippage. Parameters were not fitted.",
    results,
  };
  writeFileSync(join(OUT, "ALEXIS_PAPER_EXPANDED.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "expanded paper evaluation failed");
  process.exit(1);
});
