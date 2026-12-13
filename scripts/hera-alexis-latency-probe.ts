import { readFileSync, writeFileSync } from "node:fs";
import { coordinateResearchDetailed } from "../lib/server/hera/researchAgents.ts";
import { buildAlexisBriefing } from "../lib/server/alexis/intelligence.ts";

const text = readFileSync(".env.local", "utf8");
for (const line of text.split(/\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (!match) continue;
  let value = match[2].trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  if (process.env[match[1]] == null) process.env[match[1]] = value;
}

const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const heraStarted = Date.now();
const hera = await coordinateResearchDetailed(
  { question: `post optimization latency ${mint}`, market: "", security: "", history: "" },
  { env: process.env },
);
const heraMs = Date.now() - heraStarted;
const alexisStarted = Date.now();
const alexis = await buildAlexisBriefing({
  question: `Paper briefing latency ${mint}`,
  mint,
  simulatedWalletSol: 1,
  env: process.env,
});
const alexisMs = Date.now() - alexisStarted;
const report = {
  heraMs,
  alexisMs,
  heraMarket: hera.marketFreshness,
  heraSecurity: hera.securityFreshness,
  heraHasTimestamp: hera.brief.includes("asOf="),
  heraHasConfidence: hera.brief.includes("confidence="),
  heraHasBirdeye: /Birdeye:(LIVE|CACHED|UNAVAILABLE|NOT_CONFIGURED|QUOTA)/.test(hera.brief) || hera.brief.includes("Birdeye"),
  heraHasConflict: hera.brief.includes("conflict="),
  alexisSimulationOnly: alexis.simulationOnly,
  alexisLiveFills: alexis.lockdown.mayExecuteRealFills,
  alexisHasHeraResearch: alexis.market.includes("RESEARCH COORDINATOR"),
};
writeFileSync("docs/testing-reports/hera-alexis-intelligence-20261210/AFTER_LATENCY.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
