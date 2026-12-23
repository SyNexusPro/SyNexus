/**
 * Spotter continuous market monitoring.
 * Uses existing read-only market clients. Does not approve, size, or execute.
 * Missing provider data stays missing. An inactive market is recorded separately.
 */
import { buildDexMarketBrief, WRAPPED_SOL_MINT } from "../../market/dexscreener.js";
import { fetchRaydiumMarket } from "../../market/raydiumMarket.js";
import { fetchBirdeyePriceUsd } from "../../market/birdeye.js";
import { fetchRugcheckSummary } from "../../market/rugcheck.js";
import { fetchNansenTokenBrief } from "../../market/nansen.js";
import { fetchArkhamAddressBrief } from "../../market/arkham.js";
import { probeHelius, probeShyft, recentSignatures } from "../../helius/client.js";
import { probeFluxHealth } from "../../market/fluxRpc.js";
import { compareSolanaRoute } from "../../hera/routeCompare.js";
import { assessSwap } from "../../market/buyGate.js";
import { measureHolderConcentration } from "../../hera/researchAgents.js";
import { assertRoleMay } from "./permissions.js";
import { publishAgentMessage } from "./agentBus.js";
import { appendJournal } from "./journal.js";
import {
  previousSharedSnapshot,
  publishSharedSnapshot,
  type SharedMarketSnapshot,
} from "./sharedIntel.js";

type Env = Record<string, string | undefined>;

export const SPOTTER_WATCHLIST = [
  { chain: "solana", mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK" },
  { chain: "solana", mint: WRAPPED_SOL_MINT, symbol: "SOL" },
] as const;

const lastScanAt = new Map<string, number>();
const seenFingerprints = new Map<string, number>();
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let cycles = 0;
let lastCycleAt: string | null = null;
let lastError: string | null = null;

function positive(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function spotterMonitorStatus() {
  return {
    running,
    cycles,
    lastCycleAt,
    lastError,
    watchlist: SPOTTER_WATCHLIST.map((row) => ({ ...row })),
    intervalMs: 60_000,
    simulationOnly: true,
  };
}

export function resetSpotterForTests() {
  stopSpotterMonitor();
  lastScanAt.clear();
  seenFingerprints.clear();
  cycles = 0;
  lastCycleAt = null;
  lastError = null;
}

export async function scanMint(input: {
  chain: string;
  mint: string;
  symbol?: string;
  env: Env;
  fetchImpl?: typeof fetch;
  now?: Date;
  minIntervalMs?: number;
}): Promise<SharedMarketSnapshot> {
  const permission = assertRoleMay("spotter", "detect");
  if (!permission.ok) {
    throw new Error(permission.reason || "Spotter cannot detect.");
  }
  const now = input.now ?? new Date();
  const key = `${input.chain}:${input.mint}`;
  const minInterval = input.minIntervalMs ?? 15_000;
  const previousAt = lastScanAt.get(key) ?? 0;
  if (now.getTime() - previousAt < minInterval) {
    const cached = previousSharedSnapshot(input.chain, input.mint);
    if (cached) return cached;
  }
  lastScanAt.set(key, now.getTime());
  const fetchImpl = input.fetchImpl ?? fetch;
  const observedAt = now.toISOString();

  const [dex, raydium, birdeye, rug, nansen, arkham, holders, route, screen, helius, shyft, flux, activity] = await Promise.all([
    buildDexMarketBrief({ address: input.mint, chainId: input.chain, env: input.env, fetchImpl }).catch(() => null),
    input.chain === "solana" ? fetchRaydiumMarket(input.mint, input.env, fetchImpl).catch(() => null) : Promise.resolve(null),
    input.chain === "solana" ? fetchBirdeyePriceUsd(input.mint, input.env, fetchImpl).catch(() => null) : Promise.resolve(null),
    input.chain === "solana" ? fetchRugcheckSummary(input.mint, input.env, fetchImpl).catch(() => null) : Promise.resolve(null),
    input.chain === "solana" ? fetchNansenTokenBrief(input.mint, input.env, fetchImpl).catch(() => null) : Promise.resolve(null),
    fetchArkhamAddressBrief(input.mint, input.env, fetchImpl, input.chain).catch(() => null),
    input.chain === "solana" ? measureHolderConcentration(input.mint, input.env, fetchImpl).catch(() => null) : Promise.resolve(null),
    input.chain === "solana" ? compareSolanaRoute(input.mint, input.env, fetchImpl).catch(() => null) : Promise.resolve(null),
    input.chain === "solana" ? assessSwap(input.mint, fetchImpl, now, input.env).catch(() => null) : Promise.resolve(null),
    probeHelius(input.env, fetchImpl).catch(() => null),
    probeShyft(input.env, fetchImpl).catch(() => null),
    probeFluxHealth(input.env, fetchImpl).catch(() => null),
    input.chain === "solana" ? recentSignatures(input.env, input.mint, fetchImpl).catch(() => null) : Promise.resolve(null),
  ]);

  const sources: SharedMarketSnapshot["sources"] = [];
  const dexPrice = positive(dex?.pair?.priceUsd);
  const dexLiq = positive(dex?.pair?.liquidity?.usd);
  const dexVol = positive(dex?.pair?.volume?.h24);
  const buys = dex?.pair?.txns?.h24?.buys ?? null;
  const sells = dex?.pair?.txns?.h24?.sells ?? null;
  sources.push({
    source: "dexscreener",
    upstream: "dexscreener",
    status: !dex ? "missing" : dex.ok ? (dex.freshness === "CACHED" ? "cached" : "live") : dex.pair ? "inactive" : "missing",
    priceUsd: dexPrice,
    liquidityUsd: dexLiq,
    volumeUsd: dexVol,
    buys: typeof buys === "number" ? buys : null,
    sells: typeof sells === "number" ? sells : null,
    observedAt,
    detail: dex?.summary || "DexScreener did not return a reading.",
  });
  sources.push({
    source: "raydium",
    upstream: "raydium",
    status: !raydium ? "missing" : raydium.ok ? (raydium.freshness === "CACHED" ? "cached" : "live") : "unavailable",
    priceUsd: positive(raydium?.priceUsd),
    liquidityUsd: positive(raydium?.liquidityUsd),
    volumeUsd: positive(raydium?.volume24hUsd),
    buys: null,
    sells: null,
    observedAt,
    detail: raydium?.summary || "Raydium did not return a reading.",
  });
  sources.push({
    source: "birdeye",
    upstream: "birdeye",
    status: !birdeye ? "missing" : birdeye.ok ? (birdeye.freshness === "CACHED" ? "cached" : "live") : birdeye.freshness === "QUOTA" ? "unavailable" : "unavailable",
    priceUsd: positive(birdeye?.priceUsd),
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: birdeye?.summary || "Birdeye did not return a reading.",
  });

  // Majors fallback: when Dex/Raydium/Birdeye all miss price, measure CoinGecko (never invent).
  const hasVenuePrice = sources.some((row) => row.priceUsd != null && row.priceUsd > 0);
  if (!hasVenuePrice) {
    let cgPrice: number | null = null;
    let cgDetail = "CoinGecko did not return a reading.";
    try {
      const cgUrl =
        input.mint === WRAPPED_SOL_MINT
          ? "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd"
          : `https://api.coingecko.com/api/v3/simple/token_price/solana?contract_addresses=${encodeURIComponent(input.mint)}&vs_currencies=usd`;
      const cgRes = await fetchImpl(cgUrl, { signal: AbortSignal.timeout(8_000) });
      if (cgRes.ok) {
        const json = (await cgRes.json()) as Record<string, { usd?: number } | undefined>;
        if (input.mint === WRAPPED_SOL_MINT) {
          cgPrice = positive(json?.solana?.usd);
        } else {
          const row = json?.[input.mint] ?? json?.[input.mint.toLowerCase()];
          cgPrice = positive(row?.usd);
        }
        cgDetail = cgPrice != null ? `CoinGecko measured $${cgPrice}.` : "CoinGecko returned no usd price.";
      } else {
        cgDetail = `CoinGecko HTTP ${cgRes.status}.`;
      }
    } catch {
      cgDetail = "CoinGecko request failed.";
    }
    sources.push({
      source: "coingecko",
      upstream: "coingecko",
      status: cgPrice != null ? "live" : "unavailable",
      priceUsd: cgPrice,
      liquidityUsd: null,
      volumeUsd: null,
      buys: null,
      sells: null,
      observedAt,
      detail: cgDetail,
    });
  }
  sources.push({
    source: "rugcheck",
    upstream: "rugcheck",
    status: rug?.ok ? "live" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: rug?.summary || "RugCheck did not return a reading.",
  });
  sources.push({
    source: "nansen",
    upstream: "nansen",
    status: nansen?.ok ? "live" : nansen?.freshness === "NOT_CONFIGURED" ? "missing" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: nansen?.summary || "Nansen did not return a reading.",
  });
  sources.push({
    source: "arkham",
    upstream: "arkham",
    status:
      arkham?.ok
        ? "live"
        : arkham?.freshness === "NOT_CONFIGURED"
          ? "missing"
          : arkham?.freshness === "RESTRICTED"
            ? "unavailable"
            : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: arkham?.summary || "Arkham did not return a reading.",
  });
  sources.push({
    source: "helius",
    upstream: "helius",
    status: helius?.ok ? "live" : helius?.configured === false ? "missing" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: helius
      ? `Helius ${helius.reason} via ${helius.source}; slot ${helius.slot ?? "unavailable"}.`
      : "Helius did not return a reading.",
  });
  sources.push({
    source: "shyft",
    upstream: "shyft",
    status: shyft?.ok ? "live" : shyft?.configured === false ? "missing" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: shyft
      ? `Shyft ${shyft.reason}; slot ${shyft.slot ?? "unavailable"}.`
      : "Shyft did not return a reading.",
  });
  sources.push({
    source: "flux",
    upstream: "flux",
    status: flux?.ok ? "live" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: flux?.summary || "FluxRPC did not return a reading.",
  });
  sources.push({
    source: "jupiter",
    upstream: "jupiter",
    status: route?.jupiterRoundTripLossPct != null ? "live" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: route?.note || "Jupiter round-trip quote was not retrieved.",
  });
  sources.push({
    source: "goplus",
    upstream: "goplus",
    status: screen ? "live" : "unavailable",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: screen ? `${screen.note} allowed=${screen.allowed} guarantee=${screen.guarantee}` : "GoPlus screen was not retrieved.",
  });
  sources.push({
    source: "holders",
    upstream: "helius",
    status: holders ? "live" : "missing",
    priceUsd: null,
    liquidityUsd: null,
    volumeUsd: null,
    buys: null,
    sells: null,
    observedAt,
    detail: holders || "Holder concentration was not measured.",
  });

  const priced = sources.filter((row) => row.priceUsd != null);
  const missingMarketData = priced.length === 0;
  const inactiveMarket = !missingMarketData && sources.some((row) => row.source === "dexscreener" && row.status === "inactive");
  const signals: string[] = [];
  const liquidity = sources.map((row) => row.liquidityUsd).filter((value): value is number => value != null);
  const volume = sources.map((row) => row.volumeUsd).filter((value): value is number => value != null);
  if (volume.length && liquidity.length && Math.max(...liquidity) > 0 && Math.max(...volume) / Math.max(...liquidity) > 2) {
    signals.push("Unusual volume relative to measured liquidity.");
  }
  if (typeof buys === "number" && typeof sells === "number" && buys + sells > 0 && buys / (buys + sells) >= 0.65) {
    signals.push("Measured buying pressure is elevated.");
  }
  const previous = previousSharedSnapshot(input.chain, input.mint);
  const previousLiq = previous?.sources.map((row) => row.liquidityUsd).find((value) => value != null) ?? null;
  const currentLiq = liquidity.length ? Math.max(...liquidity) : null;
  if (previousLiq != null && currentLiq != null && Math.abs(currentLiq - previousLiq) / previousLiq >= 0.2) {
    signals.push("Liquidity changed by at least 20% since the previous observation.");
  }
  if (Array.isArray(activity) && activity.length >= 6) {
    signals.push(`Recent mint activity signatures=${activity.length}. This is activity, not a named whale identity.`);
  }
  const prices = priced.map((row) => row.priceUsd as number);
  if (prices.length >= 2) {
    const high = Math.max(...prices);
    const low = Math.min(...prices);
    if (high > 0 && (high - low) / high >= 0.03) {
      signals.push("Price difference between venues is at least 3%.");
    }
  }
  if (missingMarketData) signals.push("Market data is missing.");
  if (inactiveMarket) signals.push("Market is inactive.");
  signals.push("Copy-trading candidates are recorded only when copy trading is enabled. No wallet performance was invented.");

  const fingerprint = `${key}:${signals.join("|")}:${prices.map((value) => value.toFixed(8)).join(",")}`;
  const seenAt = seenFingerprints.get(fingerprint);
  if (seenAt && now.getTime() - seenAt < 60_000) {
    signals.push("Repeated signal was deduplicated.");
  } else {
    seenFingerprints.set(fingerprint, now.getTime());
    appendJournal({
      kind: "opportunity",
      simulated: true,
      payload: { chain: input.chain, mint: input.mint, symbol: input.symbol ?? null, signals, missingMarketData, inactiveMarket },
    });
  }

  const snapshot: SharedMarketSnapshot = {
    chain: input.chain,
    mint: input.mint,
    symbol: input.symbol ?? dex?.pair?.baseToken?.symbol ?? null,
    observedAt,
    sources,
    signals,
    missingMarketData,
    inactiveMarket,
  };
  publishSharedSnapshot(snapshot);
  publishAgentMessage({
    from: "spotter",
    to: "researcher",
    topic: "detection",
    mint: input.mint,
    body: `Shared snapshot ${input.chain}:${input.mint} signals=${signals.length} missing=${missingMarketData} inactive=${inactiveMarket}`,
  });
  return snapshot;
}

export async function runSpotterCycle(env: Env, fetchImpl?: typeof fetch) {
  const results = [];
  for (const item of SPOTTER_WATCHLIST) {
    results.push(await scanMint({ ...item, env, fetchImpl, minIntervalMs: 0 }));
  }
  cycles += 1;
  lastCycleAt = new Date().toISOString();
  lastError = null;
  return results;
}

export function startSpotterMonitor(env: Env) {
  if (running) return spotterMonitorStatus();
  running = true;
  void runSpotterCycle(env).catch((error) => {
    lastError = error instanceof Error ? error.message : "Spotter cycle failed.";
  });
  timer = setInterval(() => {
    void runSpotterCycle(env).catch((error) => {
      lastError = error instanceof Error ? error.message : "Spotter cycle failed.";
    });
  }, 60_000);
  timer.unref?.();
  return spotterMonitorStatus();
}

export function stopSpotterMonitor() {
  if (timer) clearInterval(timer);
  timer = null;
  running = false;
  return spotterMonitorStatus();
}
