/**
 * Live read-only probe that Hera research and Alexis paper measurement can use provider data.
 * Never prints secrets. No trades.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { researchHeraQuestion } from "../../lib/server/hera/intelligenceRouter.ts";
import { lastSolanaRpcSource, solanaJsonRpc } from "../../lib/server/helius/client.ts";
import { measurePaperConditions } from "../../lib/server/alexis/paperMarket.ts";
import { fetchCryptoHeadlines } from "../../lib/server/market/cryptoNewsFeed.ts";
import { fetchDexJson } from "../../lib/server/market/dexscreener.ts";
import { liveExecutionPermitted } from "../../lib/server/alexis/liveLockdown.ts";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs/testing-reports/titan-remediation-20261211");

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

async function main() {
  mkdirSync(OUT, { recursive: true });
  const env = loadEnv();
  const mint = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
  const started = Date.now();

  let dex: { ok: boolean; ms: number; detail: string } = { ok: false, ms: 0, detail: "not run" };
  const dexStart = Date.now();
  try {
    const payload = await fetchDexJson(`https://api.dexscreener.com/latest/dex/tokens/${mint}`);
    const pairs = payload && typeof payload === "object" && Array.isArray((payload as { pairs?: unknown }).pairs)
      ? (payload as { pairs: Array<{ baseToken?: { symbol?: string }; priceUsd?: string }> }).pairs
      : [];
    dex = {
      ok: pairs.length > 0,
      ms: Date.now() - dexStart,
      detail: pairs[0] ? `symbol=${pairs[0].baseToken?.symbol || "unknown"} priceUsd=${pairs[0].priceUsd || "missing"}` : "no pairs",
    };
  } catch (error) {
    dex = { ok: false, ms: Date.now() - dexStart, detail: error instanceof Error ? error.message : "error" };
  }

  const rpcStart = Date.now();
  let rpc: { ok: boolean; ms: number; source: string; detail: string };
  try {
    const result = await solanaJsonRpc(env, "getAccountInfo", [mint, { encoding: "base64" }]);
    rpc = {
      ok: Boolean(result),
      ms: Date.now() - rpcStart,
      source: lastSolanaRpcSource(),
      detail: result && typeof result === "object" && "value" in (result as object) ? "account payload returned" : "unexpected payload",
    };
  } catch (error) {
    rpc = { ok: false, ms: Date.now() - rpcStart, source: lastSolanaRpcSource(), detail: error instanceof Error ? error.message : "error" };
  }

  const newsStart = Date.now();
  const headlines = await fetchCryptoHeadlines(fetch, env);
  const news = {
    ok: headlines.length > 0,
    ms: Date.now() - newsStart,
    count: headlines.length,
    sources: [...new Set(headlines.map((item) => item.source))],
    sample: headlines.slice(0, 3).map((item) => `${item.source}: ${item.title}`),
  };

  const researchStart = Date.now();
  const research = await researchHeraQuestion("Is BONK safe and what is the liquidity?", env);
  const headlinesResearch = await researchHeraQuestion("What are the latest crypto headlines?", env);
  const hera = {
    ms: Date.now() - researchStart,
    mentionsMint: research.includes(mint),
    mentionsLiquidity: /liquidity/i.test(research),
    mentionsUnavailable: /UNAVAILABLE|rate_limited|429/i.test(research),
    newsUsedFallbackOrHeadlines: /headline|CoinDesk|Cointelegraph|News/i.test(headlinesResearch),
    researchExcerpt: research.replace(/\s+/g, " ").slice(0, 420),
    headlineExcerpt: headlinesResearch.replace(/\s+/g, " ").slice(0, 280),
  };

  const paperStart = Date.now();
  const paper = await measurePaperConditions({ mint, amountSol: 0.1, env });
  const alexis = {
    ms: Date.now() - paperStart,
    ok: paper.ok,
    reason: paper.reason,
    liquidityUsd: paper.liquidityUsd,
    priceUsd: paper.priceUsd,
    slippageBps: paper.slippageBps,
    networkFeeSol: paper.networkFeeSol,
    tradingFeeSol: paper.tradingFeeSol,
    liveExecutionPermitted: liveExecutionPermitted(env),
  };

  const report = {
    generatedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    dex,
    rpc,
    news,
    hera,
    alexis,
    liveTradingExecuted: false,
  };
  writeFileSync(join(OUT, "LIVE_TOOL_PROBE.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "probe failed");
  process.exit(1);
});
