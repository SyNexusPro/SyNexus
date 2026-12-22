/**
 * Records real Jupiter quotes. Quote only: nothing is signed or sent.
 * Each sample asks for a round trip, waits, then asks again, so the later quote shows what a slow order would have received.
 * Usage: npx tsx scripts/alexis-risk-opt/sample-quotes.ts [rounds]
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { EXECUTION_MINTS, quoteRoundTrip, USDC } from "../../lib/server/alexis/execution/routes";

const rounds = Number(process.argv[2] ?? 6);
const out = ".alexis-intelligence/quotes.jsonl";
mkdirSync(".alexis-intelligence", { recursive: true });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
for (let k = 0; k < rounds; k += 1) {
  for (const [asset, m] of Object.entries(EXECUTION_MINTS)) {
    for (const usd of [100, 1000]) {
      const first = await quoteRoundTrip(m, usd, ["any", "direct"]);
      await wait(Math.max(0, 20_000 - 1_100 * 4));
      const later = await quoteRoundTrip(m, usd, ["any"]);
      const a = first.find((q) => q.route === "any"), b = later[0];
      const lateFillPct = a?.outBase && b?.outBase ? (1 - b.outBase / a.outBase) * 100 : null;
      appendFileSync(out, JSON.stringify({ at: new Date().toISOString(), asset, usd, routes: first, lateFillPct, quoteToken: USDC }) + "\n");
    }
  }
}
console.log("QUOTES_DONE");
