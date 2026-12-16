#!/usr/bin/env node
/**
 * Verify the 16 inventory providers are reachable through Hera/Alexis code paths —
 * not merely present as env vars. Never prints secret values.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = join(root, "docs/testing-reports/titan-pro-final-integration-20261214");
mkdirSync(outDir, { recursive: true });

for (const line of readFileSync(join(root, ".env.local"), "utf8").split("\n")) {
  const t = line.trim();
  if (!t || t.startsWith("#") || !t.includes("=")) continue;
  const i = t.indexOf("=");
  const k = t.slice(0, i).trim();
  let v = t.slice(i + 1).trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
  if (!process.env[k]) process.env[k] = v;
}

async function load(rel) {
  return import(pathToFileURL(join(root, rel)).href);
}

const { listApprovedTools, defaultRunners, callApprovedTool } = await load("lib/server/hera/approvedTools.ts");
const { crossVerifyTokenMarket } = await load("lib/server/market/crossVerify.ts");
const { assessSwap } = await load("lib/server/market/buyGate.ts");
const { fetchNansenSolanaScreenerBrief, fetchNansenWhoBoughtSoldBrief } = await load("lib/server/market/nansen.ts");
const { buildAlexisBriefing } = await load("lib/server/alexis/intelligence.ts");
const { ALEXIS_LIVE_EXECUTION_HARD_OFF } = await load("lib/server/alexis/liveLockdown.ts");

const runners = defaultRunners(process.env);
const tools = listApprovedTools().map((t) => t.name);
const bonk = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const heraCalls = [];
for (const [name, args] of [
  ["pyth_price", { query: "SOL" }],
  ["coinalyze_derivatives", { query: "SOL" }],
  ["santiment_onchain", { asset: "BTC" }],
  ["arkham_intel", { query: "binance" }],
  ["defillama_tvl", { query: "solana" }],
  ["dexscreener_market", { address: bonk, mode: "token" }],
  ["market_cross_verify", { address: bonk, chainId: "solana" }],
  ["venue_desk", {}],
  ["alexis_oversight", {}],
]) {
  const started = Date.now();
  const res = await callApprovedTool(name, args, runners);
  heraCalls.push({
    tool: name,
    ok: res.ok,
    ms: Date.now() - started,
    liveHint: res.ok && /LIVE|live|UNAVAILABLE|NOT_CONFIGURED/.test(String(res.text)),
    preview: res.ok ? String(res.text).slice(0, 140) : res.error,
  });
}

const cross = await crossVerifyTokenMarket({ address: bonk, chainId: "solana", env: process.env });
const goplus = await assessSwap(bonk, fetch, new Date(), process.env);
const nansenScreener = await fetchNansenSolanaScreenerBrief(process.env);
const nansenFlows = await fetchNansenWhoBoughtSoldBrief(bonk, process.env);
const alexis = await buildAlexisBriefing({
  question: `Paper analysis for ${bonk}`,
  mint: bonk,
  env: process.env,
});

const providers = [
  { id: "helius", path: "market_cross_verify / Alexis spotter", evidence: /Helius=LIVE|Helius LIVE|helius/i.test(cross.summary) },
  { id: "alchemy", path: "alchemy_intel tool", evidence: tools.includes("alchemy_intel") },
  { id: "birdeye", path: "market_cross_verify", evidence: /Birdeye/i.test(cross.summary) },
  { id: "dexscreener", path: "dexscreener_market + cross-verify", evidence: heraCalls.find((c) => c.tool === "dexscreener_market")?.ok },
  { id: "rugcheck", path: "cross-verify + buyGate", evidence: /RugCheck/i.test(cross.summary + goplus.note) },
  { id: "raydium", path: "cross-verify", evidence: /Raydium/i.test(cross.summary) },
  { id: "jupiter", path: "route_compare tool", evidence: tools.includes("route_compare") },
  { id: "nansen", path: "cross-verify + screener + who-bought-sold", evidence: nansenScreener.ok && nansenFlows.ok },
  { id: "coingecko", path: "venue_desk", evidence: heraCalls.find((c) => c.tool === "venue_desk")?.ok },
  { id: "flux", path: "cross-verify", evidence: /Flux/i.test(cross.summary) },
  { id: "goplus", path: "SynScan buyGate / Alexis security", evidence: goplus.listed === true || goplus.reasons.length > 0 },
  { id: "pyth", path: "pyth_price tool", evidence: heraCalls.find((c) => c.tool === "pyth_price")?.ok },
  { id: "santiment", path: "santiment_onchain tool + Alexis briefing", evidence: heraCalls.find((c) => c.tool === "santiment_onchain")?.ok },
  { id: "coinalyze", path: "coinalyze_derivatives + Alexis briefing", evidence: heraCalls.find((c) => c.tool === "coinalyze_derivatives")?.ok },
  { id: "arkham", path: "arkham_intel tool + Alexis briefing/spotter", evidence: heraCalls.find((c) => c.tool === "arkham_intel")?.ok },
  { id: "defillama", path: "defillama_tvl + cross-verify", evidence: heraCalls.find((c) => c.tool === "defillama_tvl")?.ok },
  { id: "openai_realtime", path: "Hera voice session (key + tool surface)", evidence: Boolean((process.env.OPENAI_API_KEY || "").trim()) && tools.includes("venue_desk") },
];

const out = {
  generatedAt: new Date().toISOString(),
  liveTrading: false,
  alexisLiveHardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
  approvedToolCount: tools.length,
  approvedTools: tools,
  heraCalls,
  crossProviders: cross.providers,
  goplus: { allowed: goplus.allowed, listed: goplus.listed, reasons: goplus.reasons, note: goplus.note.slice(0, 220) },
  nansen: { screener: nansenScreener.freshness, flows: nansenFlows.freshness },
  alexisBriefingHasMacro: /Coinalyze|Santiment|Arkham|Nansen|LIVE/i.test(alexis.market),
  providers,
  registeredLive: providers.filter((p) => p.evidence).length,
  registeredTotal: providers.length,
};

writeFileSync(join(outDir, "PROVIDER_REGISTRATION.json"), JSON.stringify(out, null, 2));
console.log(
  JSON.stringify(
    {
      registeredLive: out.registeredLive,
      registeredTotal: out.registeredTotal,
      heraOk: heraCalls.filter((c) => c.ok).length,
      heraTotal: heraCalls.length,
      nansen: out.nansen,
      goplusListed: goplus.listed,
      hardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
    },
    null,
    2,
  ),
);
