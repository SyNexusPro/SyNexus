#!/usr/bin/env node
/**
 * Fetch real public hourly candles (Coinbase Exchange, no key) for the risk-optimization study.
 * Read-only market data. Saves JSON per asset. Usage: node fetch-candles.mjs [pages=30]
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Fixed, non-overlapping historical cross-check. Never overwrite the prior risk study.
const entryStudy = process.argv[2] === "--entry-2025";
const OUT = join(process.cwd(), "docs/testing-reports/alexis-risk-opt-20261216", entryStudy ? "entry-2025" : "data");
mkdirSync(OUT, { recursive: true });
const pages = entryStudy ? 30 : Number(process.argv[2] || 30);
const PRODUCTS = entryStudy ? ["SOL", "BTC", "ETH"] : ["SOL", "BTC", "ETH", "LINK", "AVAX", "DOGE", "ADA", "XRP", "LTC", "DOT", "BONK", "UNI"];
const G = 3600;

async function page(product, endSec) {
  const span = G * 280;
  const url = `https://api.exchange.coinbase.com/products/${product}-USD/candles?granularity=${G}&start=${new Date((endSec - span) * 1000).toISOString()}&end=${new Date(endSec * 1000).toISOString()}`;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20000) });
    if (r.status === 429) { await new Promise((x) => setTimeout(x, 1500)); continue; }
    if (!r.ok) throw new Error(`${product} HTTP ${r.status}`);
    return r.json();
  }
  throw new Error(`${product} rate limited`);
}

const summary = {};
for (const sym of PRODUCTS) {
  const byT = new Map();
  const end = entryStudy ? Date.parse("2025-12-30T00:00:00Z") / 1000 : Math.floor(Date.now() / 1000);
  try {
    for (let p = 0; p < pages; p += 1) {
      const rows = await page(sym, end - p * G * 280);
      if (!Array.isArray(rows) || rows.length === 0) break;
      for (const row of rows) {
        if (!Array.isArray(row) || row.length < 6) continue;
        if (entryStudy && (row[0] >= end || row[0] < end - G * 280 * pages)) continue;
        byT.set(row[0], { t: row[0], o: row[3], h: row[2], l: row[1], c: row[4], v: row[5] });
      }
      await new Promise((x) => setTimeout(x, 150));
    }
  } catch (e) {
    summary[sym] = { error: String(e.message || e) };
    continue;
  }
  const candles = [...byT.values()].filter((c) => [c.o, c.h, c.l, c.c].every((n) => Number.isFinite(n) && n > 0)).sort((a, b) => a.t - b.t);
  if (candles.length < 1500) { summary[sym] = { skipped: `only ${candles.length} bars` }; continue; }
  writeFileSync(join(OUT, `${sym}.json`), JSON.stringify(candles));
  summary[sym] = { bars: candles.length, from: new Date(candles[0].t * 1000).toISOString(), to: new Date(candles.at(-1).t * 1000).toISOString() };
  console.log(sym, summary[sym]);
}
writeFileSync(join(OUT, "_manifest.json"), JSON.stringify({ source: "Coinbase Exchange public candles", granularity: "1h", fetchedAt: new Date().toISOString(), summary }, null, 2));
if (entryStudy && PRODUCTS.some(sym => !summary[sym]?.bars)) process.exitCode = 1;
