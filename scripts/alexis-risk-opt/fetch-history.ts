/** Hourly history since 2022 for the 12 shadow assets, into .alexis-intelligence/history (gitignored). Resumable. */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { fetchClosedCandles } from "../../lib/server/alexis/learningState";
import { SHADOW_PRODUCTS } from "../../lib/server/alexis/performance/adaptiveLearner";
const dir = ".alexis-intelligence/history";
mkdirSync(dir, { recursive: true });
const from = Date.UTC(2022, 0, 1) / 1000;
const now = Math.floor(Date.now() / 1000);
for (const [asset, product] of Object.entries(SHADOW_PRODUCTS)) {
  const path = `${dir}/${asset}.json`;
  if (existsSync(path)) continue;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const rows = await fetchClosedCandles(product, from, now);
      let gaps = 0;
      for (let i = 1; i < rows.length; i += 1) gaps += rows[i]!.t - rows[i - 1]!.t > 3600 ? 1 : 0;
      writeFileSync(path, JSON.stringify(rows));
      console.log(asset, rows.length, "bars from", new Date(rows[0]!.t * 1000).toISOString().slice(0, 10), "gaps", gaps);
      break;
    } catch (e) {
      console.log(asset, "attempt", attempt, String(e));
      if (attempt === 4) break;
      await new Promise((r) => setTimeout(r, 5000 * attempt));
    }
  }
}
console.log("HISTORY_DONE");
