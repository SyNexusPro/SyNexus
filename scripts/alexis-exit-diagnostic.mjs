#!/usr/bin/env node
/**
 * Read-only diagnostic for the Alexis paper desk. Does not touch the running desk.
 *
 * Question: why do paper positions close within one cycle at about +/-0.1% when the
 * stop is 12% and the peak giveback is 10%?
 *
 * Method: scan SOL several times with the same collector the desk uses, print the
 * price and liquidity each source returns, and replay the desk's protect step
 * (first positive price / first positive liquidity) against the first reading as the
 * entry. Prints which exit reasons would fire. Prints no secrets.
 *
 * Usage: npx tsx scripts/alexis-exit-diagnostic.mjs [rounds] [gapSeconds]
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.cwd());
const envPath = join(root, ".env.local");
if (existsSync(envPath)) {
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    const k = t.slice(0, i).trim();
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (!process.env[k]) process.env[k] = v;
  }
}

const rounds = Number(process.argv[2] || 5);
const gapMs = Number(process.argv[3] || 20) * 1000;
const load = (rel) => import(pathToFileURL(join(root, rel)).href);

const { scanMint } = await load("lib/server/alexis/division/spotterMonitor.ts");
const { inspectOpenPosition } = await load("lib/server/alexis/division/positions.ts");

const SOL = "So11111111111111111111111111111111111111112";
const first = (snap, key) => snap.sources.map((s) => s[key]).find((p) => typeof p === "number" && p > 0) ?? null;
const fmt = (n) => (n == null ? "-" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 }));

let entry = null;
for (let i = 0; i < rounds; i += 1) {
  const snap = await scanMint({ chain: "solana", mint: SOL, symbol: "SOL", env: process.env, minIntervalMs: 0 });
  const price = first(snap, "priceUsd");
  const liq = first(snap, "liquidityUsd");
  console.log(`\nround ${i + 1} ${new Date().toISOString()}  desk picks price=${fmt(price)} liq=${fmt(liq)}`);
  for (const s of snap.sources) {
    if (s.priceUsd == null && s.liquidityUsd == null) continue;
    console.log(`  ${s.source.padEnd(12)} status=${String(s.status).padEnd(10)} price=${fmt(s.priceUsd)} liq=${fmt(s.liquidityUsd)}`);
  }
  if (!entry) {
    entry = { price, liq };
    console.log("  (entry reading)");
  } else if (price != null) {
    const changePct = ((price / entry.price) - 1) * 100;
    const alert = inspectOpenPosition({
      id: "diag",
      mint: SOL,
      chain: "solana",
      liquidityUsd: liq,
      previousLiquidityUsd: entry.liq,
      exitPriceUsd: price,
      previousExitPriceUsd: entry.price,
      permissionsChanged: false,
      suspiciousWhale: Boolean(snap.signals.some((s) => /whale|concentration/i.test(s))),
      securityWarning: Boolean(snap.signals.some((s) => /rug|scam|honeypot/i.test(s))),
      stopTriggered: false,
      openedAt: new Date().toISOString(),
      holdingLimitMs: 7 * 24 * 3600 * 1000,
      unresolvedTransaction: false,
      walletSol: 18.159,
      accountingSol: 18.159,
    });
    console.log(`  vs entry: price ${changePct.toFixed(3)}%  liq ratio ${(entry.liq && liq ? liq / entry.liq : NaN).toFixed(3)}`);
    console.log(`  exit reasons that would fire: ${alert.reasons.length ? alert.reasons.join(" | ") : "none"}`);
    const signals = snap.signals.filter((s) => /whale|concentration|rug|scam|honeypot/i.test(s));
    if (signals.length) console.log(`  signals matching exit regexes: ${signals.join(" | ").slice(0, 300)}`);
  }
  if (i < rounds - 1) await new Promise((r) => setTimeout(r, gapMs));
}
process.exit(0);
