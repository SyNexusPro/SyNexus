/**
 * Isolated Alexis completion measurements.
 * Does not deploy, sign, or apply production migrations.
 * Prints measured status only. Never prints secret values.
 */
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { probeHelius } from "../../lib/server/helius/client.js";
import { probeAlchemy, probeAllAlchemyNetworks } from "../../lib/server/alchemy/client.js";
import { probeFluxHealth } from "../../lib/server/market/fluxRpc.js";
import { fetchBirdeyePriceUsd } from "../../lib/server/market/birdeye.js";
import { fetchRaydiumMarket } from "../../lib/server/market/raydiumMarket.js";
import { fetchRugcheckSummary } from "../../lib/server/market/rugcheck.js";
import { fetchNansenTokenBrief } from "../../lib/server/market/nansen.js";
import { buildDexMarketBrief } from "../../lib/server/market/dexscreener.js";
import { compareSolanaRoute } from "../../lib/server/hera/routeCompare.js";
import { assessSwap } from "../../lib/server/market/buyGate.js";
import { crossVerifyTokenMarket } from "../../lib/server/market/crossVerify.js";
import { scanMint, runSpotterCycle, stopSpotterMonitor } from "../../lib/server/alexis/division/spotterMonitor.js";
import { measureForwardPaper, measureRegimes, summarizeRegime, type MarketRegime } from "../../lib/server/alexis/division/paperPerformance.js";
import { researchHeraQuestion } from "../../lib/server/hera/intelligenceRouter.js";
import { heraAlexisOversightText } from "../../lib/server/alexis/division/oversight.js";
import { controlAlexisSession, getOrCreateAlexisSession, screenAlexisTrade, updateAlexisSession } from "../../lib/server/alexis/sessions.js";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "../../lib/server/alexis/liveLockdown.js";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

function loadEnv() {
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
    const i = trimmed.indexOf("=");
    const key = trimmed.slice(0, i).trim();
    let value = trimmed.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (!process.env[key]) process.env[key] = value;
  }
}

async function timed<T>(label: string, fn: () => Promise<T>): Promise<{ label: string; ok: boolean; ms: number; detail: string }> {
  const started = Date.now();
  try {
    const value = await fn();
    return { label, ok: true, ms: Date.now() - started, detail: JSON.stringify(value).slice(0, 500) };
  } catch (error) {
    return { label, ok: false, ms: Date.now() - started, detail: error instanceof Error ? error.message : "failed" };
  }
}

async function fetchCloses(product: string): Promise<number[]> {
  const closes: number[] = [];
  const end = Math.floor(Date.now() / 1000);
  for (let page = 0; page < 3; page += 1) {
    const sliceEnd = end - page * 250 * 86400;
    const sliceStart = sliceEnd - 250 * 86400;
    const url = `https://api.exchange.coinbase.com/products/${product}/candles?granularity=86400&start=${new Date(sliceStart * 1000).toISOString()}&end=${new Date(sliceEnd * 1000).toISOString()}`;
    const response = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${product} HTTP ${response.status}`);
    const rows = (await response.json()) as number[][];
    for (const row of rows) {
      if (Array.isArray(row) && typeof row[4] === "number") closes.push(row[4]);
    }
  }
  return closes.reverse();
}

async function main() {
  loadEnv();
  const env = process.env;
  const report: Record<string, unknown> = {
    generatedAt: new Date().toISOString(),
    liveExecutionHardOff: ALEXIS_LIVE_EXECUTION_HARD_OFF,
    liveTradingEnabled: env.ALEXIS_LIVE_TRADING_ENABLED ?? null,
  };

  const api: Record<string, unknown> = {};
  api.helius = await timed("helius", async () => probeHelius(env));
  api.alchemyEth = await timed("alchemy", async () => {
    const probe = await probeAlchemy(env, "eth-mainnet");
    return { configured: probe.configured, ok: probe.ok, reason: probe.reason, blockNumber: probe.blockNumber, failoverUsed: probe.failoverUsed };
  });
  api.alchemyNetworks = await timed("alchemy-networks", async () => {
    const probes = await probeAllAlchemyNetworks(env);
    return probes.map((probe) => ({ network: probe.network, configured: probe.configured, ok: probe.ok, reason: probe.reason }));
  });
  api.flux = await timed("flux", async () => {
    const probe = await probeFluxHealth(env);
    return { ok: probe.ok, freshness: probe.freshness, slot: probe.slot };
  });
  api.birdeye = await timed("birdeye", async () => {
    const price = await fetchBirdeyePriceUsd(BONK, env);
    return { ok: price.ok, freshness: price.freshness, priceUsd: price.priceUsd };
  });
  api.raydium = await timed("raydium", async () => {
    const market = await fetchRaydiumMarket(BONK, env);
    return { ok: market.ok, freshness: market.freshness, priceUsd: market.priceUsd, liquidityUsd: market.liquidityUsd, volume24hUsd: market.volume24hUsd };
  });
  api.rugcheck = await timed("rugcheck", async () => {
    const rug = await fetchRugcheckSummary(BONK, env);
    return { ok: rug.ok, freshness: rug.freshness, scoreNormalised: rug.scoreNormalised, rugged: rug.rugged };
  });
  api.nansen = await timed("nansen", async () => {
    const brief = await fetchNansenTokenBrief(BONK, env);
    return { ok: brief.ok, freshness: brief.freshness, creditsUsed: brief.creditsUsed };
  });
  api.dexscreener = await timed("dexscreener", async () => {
    const brief = await buildDexMarketBrief({ address: BONK, chainId: "solana", env });
    return { ok: brief.ok, freshness: brief.freshness, priceUsd: brief.pair?.priceUsd ?? null, liquidityUsd: brief.pair?.liquidity?.usd ?? null };
  });
  api.jupiter = await timed("jupiter", async () => {
    const route = await compareSolanaRoute(BONK, env);
    return { jupiterRoundTripLossPct: route.jupiterRoundTripLossPct, executesTrades: route.executesTrades, note: route.note };
  });
  api.goplus = await timed("goplus", async () => {
    const screen = await assessSwap(BONK, fetch, new Date(), env);
    return { allowed: screen.allowed, listed: screen.listed, guarantee: screen.guarantee, authenticated: screen.note.includes("authenticated"), reasons: screen.reasons };
  });
  api.coingecko = await timed("coingecko", async () => {
    const key = (env.COINGECKO_API_KEY || "").trim();
    const base = (env.COINGECKO_API_URL || "https://api.coingecko.com/api/v3").replace(/\/$/, "");
    const headers: Record<string, string> = { accept: "application/json" };
    if (key) headers["x-cg-demo-api-key"] = key;
    const response = await fetch(`${base}/simple/price?ids=solana&vs_currencies=usd`, { headers, signal: AbortSignal.timeout(10000) });
    const body = response.ok ? await response.json() as { solana?: { usd?: number } } : null;
    return { status: response.status, priceUsd: body?.solana?.usd ?? null, keyed: Boolean(key) };
  });
  api.crossVerify = await timed("cross-verify", async () => {
    const cross = await crossVerifyTokenMarket({ address: BONK, chainId: "solana", env });
    return { agreement: cross.agreement, providers: cross.providers };
  });

  const prices = [
    Number((api.raydium as { detail: string }).detail && JSON.parse((api.raydium as { detail: string }).detail).priceUsd),
    Number(JSON.parse((api.dexscreener as { detail: string }).detail).priceUsd),
    Number(JSON.parse((api.birdeye as { detail: string }).detail).priceUsd),
  ].filter((value) => Number.isFinite(value) && value > 0);
  const priceSpreadPct = prices.length >= 2 ? Number((((Math.max(...prices) - Math.min(...prices)) / Math.max(...prices)) * 100).toFixed(2)) : null;
  report.apis = api;
  report.bonkPriceComparison = { samples: prices.length, spreadPct: priceSpreadPct, prices };

  const scan = await scanMint({ chain: "solana", mint: BONK, symbol: "BONK", env, minIntervalMs: 0 });
  const cycle = await runSpotterCycle(env);
  stopSpotterMonitor();
  report.spotter = {
    mint: scan.mint,
    missingMarketData: scan.missingMarketData,
    inactiveMarket: scan.inactiveMarket,
    signals: scan.signals,
    sources: scan.sources.map((row) => ({ source: row.source, status: row.status, priceUsd: row.priceUsd, liquidityUsd: row.liquidityUsd })),
    cycleCount: cycle.length,
  };

  const controls: Record<string, unknown> = {};
  const userId = "owner-completion-check";
  const session = getOrCreateAlexisSession(userId, "owner", env);
  controls.initialStatus = session.status;
  controls.started = controlAlexisSession(userId, "start", env, "owner").status;
  controls.paused = controlAlexisSession(userId, "pause", env, "owner").status;
  controls.resumed = controlAlexisSession(userId, "start", env, "owner").status;
  controls.stopped = controlAlexisSession(userId, "stop", env, "owner").status;
  controls.emergency = controlAlexisSession(userId, "emergency_stop", env, "owner").status;
  controls.afterEmergencyStart = controlAlexisSession(userId, "start", env, "owner").status;
  const configured = updateAlexisSession(userId, { mode: "paper", risk: { budgetSol: 1, stopLossPct: 12 } }, env, "owner");
  controls.mode = configured.mode;
  controls.liveEnabled = configured.engine.liveEnabled;
  controlAlexisSession(userId, "stop", env, "owner");
  controlAlexisSession(userId, "start", env, "owner");
  const screened = await screenAlexisTrade(userId, { mint: BONK, symbol: "BONK", amountSol: 0.05 }, env, "owner");
  controls.screenAllowed = screened.allowed;
  controls.screenDetail = screened.detail.slice(0, 400);
  controls.screenStatus = screened.session.status;
  report.alexisControls = controls;

  const hera = await researchHeraQuestion("What is Alexis monitoring, trading performance, risk, and operational status?", env);
  report.hera = {
    oversight: heraAlexisOversightText(env).slice(0, 1200),
    research: hera.slice(0, 1500),
    mentionsRecordedOversight: /Alexis oversight from recorded system data/.test(hera) || /Alexis oversight from recorded system data/.test(heraAlexisOversightText(env)),
  };

  const markets: Record<string, unknown> = {};
  for (const product of ["SOL-USD", "BTC-USD", "ETH-USD"]) {
    try {
      const closes = await fetchCloses(product);
      const grouped = measureRegimes(closes, 60);
      const regimes = Object.fromEntries(
        (Object.keys(grouped) as MarketRegime[]).map((regime) => [regime, summarizeRegime(grouped[regime])]),
      );
      markets[product] = {
        samples: closes.length,
        regimes,
        forward: measureForwardPaper(closes),
      };
    } catch (error) {
      markets[product] = { error: error instanceof Error ? error.message : "failed" };
    }
  }
  report.paper = markets;

  mkdirSync("docs/testing-reports/titan-alexis-five-agent-20261211", { recursive: true });
  writeFileSync(
    "docs/testing-reports/titan-alexis-five-agent-20261211/COMPLETION_MEASUREMENTS.json",
    `${JSON.stringify(report, null, 2)}\n`,
  );
  console.log("Completion measurements written.");
}

void main();
