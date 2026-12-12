/**
 * Live read-only verification that Hera research actually uses provider data.
 * Never prints secrets. No trades.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { researchHeraQuestion } from "../../lib/server/hera/intelligenceRouter.ts";
import { crossVerifyTokenMarket } from "../../lib/server/market/crossVerify.ts";
import { fetchNansenSolanaScreenerBrief, fetchNansenTokenBrief } from "../../lib/server/market/nansen.ts";
import { lastSolanaRpcSource, probeHelius } from "../../lib/server/helius/client.ts";
import { probeAlchemy } from "../../lib/server/alchemy/client.ts";
import { fetchDexJson } from "../../lib/server/market/dexscreener.ts";
import { fetchRugcheckSummary } from "../../lib/server/market/rugcheck.ts";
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

function excerpt(text: string, limit = 220): string {
  return text.replace(/\s+/g, " ").slice(0, limit);
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  const env = loadEnv();
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] == null) process.env[key] = value;
  }
  const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

  const research = await researchHeraQuestion("Is BONK safe and what is the liquidity?", env);
  const cross = await crossVerifyTokenMarket({ address: mint, chainId: "solana", env });
  const nansenScreen = await fetchNansenSolanaScreenerBrief(env);
  const nansenToken = await fetchNansenTokenBrief(usdc, env);
  const helius = await probeHelius(env);
  const alchemyEth = await probeAlchemy(env, "eth-mainnet");
  const alchemySol = await probeAlchemy(env, "solana-mainnet");
  const rug = await fetchRugcheckSummary(mint, env);

  let dexPairs = 0;
  let dexSymbol = "";
  let dexPrice = false;
  try {
    const payload = await fetchDexJson(`https://api.dexscreener.com/latest/dex/tokens/${mint}`);
    const pairs =
      payload && typeof payload === "object" && Array.isArray((payload as { pairs?: unknown }).pairs)
        ? (payload as { pairs: Array<{ baseToken?: { symbol?: string }; priceUsd?: string }> }).pairs
        : [];
    dexPairs = pairs.length;
    dexSymbol = pairs[0]?.baseToken?.symbol || "";
    dexPrice = Boolean(pairs[0]?.priceUsd);
  } catch {
    dexPairs = 0;
  }

  const cg = await fetch("https://api.coingecko.com/api/v3/simple/token_price/solana?contract_addresses=" + mint + "&vs_currencies=usd", {
    headers: {
      accept: "application/json",
      ...(env.COINGECKO_API_KEY ? { "x-cg-demo-api-key": env.COINGECKO_API_KEY } : {}),
    },
    signal: AbortSignal.timeout(12_000),
  });
  const cgBody = (await cg.json().catch(() => ({}))) as Record<string, { usd?: number }>;
  const cgPrice = cgBody[mint]?.usd ?? cgBody[mint.toLowerCase()]?.usd;

  const report = {
    generatedAt: new Date().toISOString(),
    liveTradingExecuted: false,
    liveExecutionPermitted: liveExecutionPermitted(env),
    research: {
      usedMarketData: /liquidity|DexScreener|price|BONK/i.test(research),
      mentionsUnavailable: /UNAVAILABLE|NOT_CONFIGURED/i.test(research),
      mentionsNansen: /Nansen/i.test(research),
      mentionsRugcheck: /RugCheck|rug/i.test(research),
      excerpt: excerpt(research, 360),
    },
    crossVerify: {
      ok: cross.ok,
      providers: cross.providers,
      agreement: cross.agreement,
      dexFreshness: cross.dex.freshness,
      nansenFreshness: cross.nansen?.freshness || "SKIPPED",
      nansenOk: Boolean(cross.nansen?.ok),
      rugcheckOk: Boolean(cross.rugcheck?.ok),
      heliusNote: cross.heliusNote.slice(0, 160),
      liveTrading: cross.liveTrading,
    },
    nansen: {
      screenerOk: nansenScreen.ok,
      screenerFreshness: nansenScreen.freshness,
      tokenOk: nansenToken.ok,
      tokenFreshness: nansenToken.freshness,
      liveTrading: nansenToken.liveTrading,
    },
    coinGecko: {
      status: cg.status,
      usdPresent: typeof cgPrice === "number",
    },
    dexscreener: {
      pairs: dexPairs,
      symbol: dexSymbol,
      pricePresent: dexPrice,
    },
    rugcheck: {
      ok: Boolean(rug?.ok),
    },
    solana: {
      probeOk: helius.ok,
      slotPresent: helius.slot != null,
      source: lastSolanaRpcSource(),
    },
    alchemy: {
      ethConfigured: alchemyEth.configured,
      ethOk: alchemyEth.ok,
      ethBlockPresent: alchemyEth.blockNumber != null,
      solConfigured: alchemySol.configured,
      solOk: alchemySol.ok,
      solSlotPresent: alchemySol.blockNumber != null,
    },
  };
  writeFileSync(join(OUT, "HERA_TOOL_USAGE.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "probe failed");
  process.exit(1);
});
