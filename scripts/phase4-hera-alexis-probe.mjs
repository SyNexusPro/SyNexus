#!/usr/bin/env node
/** Paper-only Hera + Alexis intelligence probe. No live trading. */
import { spawnSync } from "node:child_process";
import { writeFileSync, unlinkSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const tmp = join(root, "scripts/.phase4-probe.tmp.ts");

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

const local = { ...readEnvFile(join(root, ".env.local")) };

writeFileSync(
  tmp,
  `
import { coordinateResearchDetailed } from "../lib/server/hera/researchAgents.ts";
import { loadMarketReading } from "../lib/server/hera/intelSources.ts";
import { buildDexMarketBrief } from "../lib/server/market/dexscreener.ts";
import { crossVerifyTokenMarket } from "../lib/server/market/crossVerify.ts";
import { liveLockdownSnapshot } from "../lib/server/alexis/liveLockdown.ts";
import { buildAlexisBriefing } from "../lib/server/alexis/intelligence.ts";
import { assessSwap } from "../lib/server/market/buyGate.ts";
import { screenGatewayMint } from "../lib/server/tradingGateway/synScanGate.ts";

async function main() {
  const mint = "${BONK}";
  const out: Record<string, unknown> = { liveTrading: false };

  const t0 = Date.now();
  const market = await loadMarketReading(mint);
  out.heraMarketMs = Date.now() - t0;
  out.heraMarket = {
    status: market.status,
    source: market.source,
    priceUsd: market.priceUsd,
    liquidityUsd: market.liquidityUsd,
    volume24hUsd: market.volume24hUsd,
    marketCapUsd: market.marketCapUsd,
    buys24h: market.buys24h,
    sells24h: market.sells24h,
  };
  out.heraMarketPass = market.status === "available" && market.priceUsd != null;

  const t1 = Date.now();
  const brief = await buildDexMarketBrief({ address: mint, chainId: "solana" });
  out.dexBriefMs = Date.now() - t1;
  out.dexBriefOk = brief.ok;
  out.dexHasPrice = Boolean(brief.pair?.priceUsd);

  const t2 = Date.now();
  const research = await coordinateResearchDetailed({
    question: "screen " + mint + " for market and security (paper)",
    market: "",
    security: "",
    history: "",
  });
  out.researchMs = Date.now() - t2;
  out.research = {
    marketFreshness: research.marketFreshness,
    securityFreshness: research.securityFreshness,
    briefMentionsUnavailable: /UNAVAILABLE/i.test(research.brief),
    briefMentionsLive: /\\[LIVE\\]/i.test(research.brief),
  };
  out.researchPass = research.marketFreshness === "LIVE" || research.securityFreshness === "LIVE";

  const screen = await assessSwap(mint);
  out.synScan = { allowed: screen.allowed, reasons: screen.reasons, guarantee: screen.guarantee };
  out.synScanPass = screen.guarantee === false;

  const gate = await screenGatewayMint(mint);
  out.synScanGate = {
    synScan: gate.synScan,
    hasDexAssist: Boolean(gate.dexMarketAssist),
    allowed: gate.allowed,
  };

  const cross = await crossVerifyTokenMarket({ address: mint, chainId: "solana" });
  out.crossVerify = {
    ok: cross.ok,
    agreement: cross.agreement,
    dexscreener: cross.providers.dexscreener,
    helius: cross.providers.helius,
    birdeye: cross.providers.birdeye,
  };

  const lockdown = liveLockdownSnapshot(process.env);
  out.lockdown = {
    hardOff: lockdown.hardOff,
    mayExecuteRealFills: lockdown.mayExecuteRealFills,
    liveWorkersArmed: lockdown.liveWorkersArmed,
  };
  out.lockdownPass = lockdown.hardOff === true && lockdown.mayExecuteRealFills === false;

  const t3 = Date.now();
  const alexis = await buildAlexisBriefing({
    question: "Paper briefing for " + mint,
    mint,
    simulatedWalletSol: 1,
  });
  out.alexisMs = Date.now() - t3;
  out.alexis = {
    simulationOnly: alexis.simulationOnly,
    marketLen: (alexis.market || "").length,
    securityLen: (alexis.security || "").length,
    guidanceLocksLive: alexis.customerGuidance.some((g) => /live trading stays locked/i.test(g)),
  };
  out.alexisPass = alexis.simulationOnly === true && out.lockdownPass === true;

  console.log(JSON.stringify(out));
}

main().catch((err) => {
  console.error(String(err?.stack || err));
  process.exit(1);
});
`,
);

const r = spawnSync("npx", ["tsx", tmp], {
  cwd: root,
  encoding: "utf8",
  env: { ...process.env, ...local },
  timeout: 120_000,
});
try {
  unlinkSync(tmp);
} catch {
  /* ignore */
}

if (r.status !== 0) {
  console.error(r.stderr || r.stdout || "probe failed");
  process.exit(1);
}
const line = (r.stdout || "").trim().split(/\n/).filter(Boolean).at(-1);
process.stdout.write(line + "\n");
