#!/usr/bin/env node
import { writeFileSync, unlinkSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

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

const local = readEnvFile(join(root, ".env.local"));
const env = {
  ...process.env,
  ...local,
  NODE_OPTIONS: [process.env.NODE_OPTIONS, "--dns-result-order=ipv4first"].filter(Boolean).join(" "),
};

function runPiece(name, source, timeoutMs = 60_000) {
  const file = join(root, `scripts/.phase4-${name}.tmp.ts`);
  writeFileSync(file, source);
  const r = spawnSync("npx", ["tsx", file], { cwd: root, encoding: "utf8", env, timeout: timeoutMs });
  try {
    unlinkSync(file);
  } catch {
    /* ignore */
  }
  const out = (r.stdout || "").trim().split(/\n/).filter(Boolean).at(-1) || "";
  const err = (r.stderr || "").trim();
  let json = null;
  try {
    json = JSON.parse(out);
  } catch {
    json = null;
  }
  return {
    name,
    ok: r.status === 0 && json != null,
    status: r.status,
    json,
    err: err.slice(0, 400),
    raw: out.slice(0, 400),
  };
}

const pieces = [];

pieces.push(
  runPiece(
    "market",
    `
import { loadMarketReading } from "../lib/server/hera/intelSources.ts";
const t0 = Date.now();
const m = await loadMarketReading("${BONK}");
console.log(JSON.stringify({
  ms: Date.now() - t0,
  status: m.status,
  source: m.source,
  priceUsd: m.priceUsd,
  liquidityUsd: m.liquidityUsd,
  volume24hUsd: m.volume24hUsd,
  marketCapUsd: m.marketCapUsd,
  buys24h: m.buys24h,
  sells24h: m.sells24h,
}));
`,
  ),
);

pieces.push(
  runPiece(
    "dexbrief",
    `
import { buildDexMarketBrief, resetDexScreenerClientState } from "../lib/server/market/dexscreener.ts";
resetDexScreenerClientState();
const t0 = Date.now();
const b = await buildDexMarketBrief({ address: "${BONK}", chainId: "solana" });
console.log(JSON.stringify({ ms: Date.now() - t0, ok: b.ok, freshness: b.freshness, price: b.pair?.priceUsd, liq: b.pair?.liquidity?.usd, boost: b.boostActive }));
`,
  ),
);

pieces.push(
  runPiece(
    "research",
    `
import { coordinateResearchDetailed } from "../lib/server/hera/researchAgents.ts";
const t0 = Date.now();
const r = await coordinateResearchDetailed({
  question: "screen ${BONK} paper",
  market: "",
  security: "",
  history: "",
});
console.log(JSON.stringify({
  ms: Date.now() - t0,
  marketFreshness: r.marketFreshness,
  securityFreshness: r.securityFreshness,
  hasLive: /\\[LIVE\\]/i.test(r.brief),
  hasUnavailable: /UNAVAILABLE/i.test(r.brief),
  cannotTrade: /cannot trade/i.test(r.brief),
}));
`,
  ),
);

pieces.push(
  runPiece(
    "synscan",
    `
import { assessSwap } from "../lib/server/market/buyGate.ts";
import { screenGatewayMint } from "../lib/server/tradingGateway/synScanGate.ts";
const t0 = Date.now();
const s = await assessSwap("${BONK}");
const g = await screenGatewayMint("${BONK}");
console.log(JSON.stringify({
  ms: Date.now() - t0,
  allowed: s.allowed,
  guarantee: s.guarantee,
  reasons: s.reasons,
  gateSynScan: g.synScan,
  dexAssistPresent: Boolean(g.dexMarketAssist),
}));
`,
  ),
);

pieces.push(
  runPiece(
    "cross",
    `
import { crossVerifyTokenMarket } from "../lib/server/market/crossVerify.ts";
const t0 = Date.now();
const c = await crossVerifyTokenMarket({ address: "${BONK}", chainId: "solana" });
console.log(JSON.stringify({
  ms: Date.now() - t0,
  ok: c.ok,
  agreement: c.agreement,
  providers: c.providers,
}));
`,
  ),
);

pieces.push(
  runPiece(
    "alexis",
    `
import { liveLockdownSnapshot } from "../lib/server/alexis/liveLockdown.ts";
import { buildAlexisBriefing } from "../lib/server/alexis/intelligence.ts";
const lockdown = liveLockdownSnapshot(process.env);
const t0 = Date.now();
const a = await buildAlexisBriefing({ question: "Paper briefing for ${BONK}", mint: "${BONK}", simulatedWalletSol: 1 });
console.log(JSON.stringify({
  ms: Date.now() - t0,
  simulationOnly: a.simulationOnly,
  hardOff: lockdown.hardOff,
  mayExecuteRealFills: lockdown.mayExecuteRealFills,
  liveWorkersArmed: lockdown.liveWorkersArmed,
  marketLen: a.market.length,
  securityLen: a.security.length,
  guidanceLocksLive: a.customerGuidance.some((g) => /live trading stays locked/i.test(g)),
}));
`,
    90_000,
  ),
);

console.log(JSON.stringify({ at: new Date().toISOString(), pieces }, null, 2));
