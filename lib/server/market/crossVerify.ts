/**
 * Cross-verify market + risk readings across SyNexus providers.
 * DexScreener + Helius + Birdeye + RugCheck (+ Nansen/Flux when keyed).
 * Advisory only — never clears SynScan / buyGate and never trades.
 */
import { buildDexMarketBrief, type DexMarketBrief } from "./dexscreener.js";
import { fetchBirdeyePriceUsd } from "./birdeye.js";
import { fetchRugcheckSummary, type RugCheckSummary } from "./rugcheck.js";
import { fetchRaydiumMarket, type RaydiumMarketSnapshot } from "./raydiumMarket.js";
import { fetchNansenTokenBrief, fetchNansenWhoBoughtSoldBrief, type NansenBrief } from "./nansen.js";
import { probeFluxHealth, type FluxHealth } from "./fluxRpc.js";
import { fetchDefiLlamaProtocolBrief, type DefiLlamaProtocolBrief } from "./defillama.js";
import { heliusConfigured, lastSolanaRpcSource, solanaJsonRpc } from "../helius/client.js";
import { selectChainProvider } from "../alchemy/providerRouter.js";

export type CrossVerifyResult = {
  ok: boolean;
  address: string;
  chainId: string;
  providers: {
    dexscreener: "LIVE" | "UNAVAILABLE";
    helius: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "SKIPPED";
    birdeye: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "SKIPPED" | "QUOTA";
    rugcheck: "LIVE" | "UNAVAILABLE" | "SKIPPED";
    raydium: "LIVE" | "UNAVAILABLE" | "SKIPPED";
    nansen: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "SKIPPED";
    flux: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "SKIPPED";
    defillama: "LIVE" | "UNAVAILABLE" | "SKIPPED";
  };
  dex: DexMarketBrief;
  rugcheck: RugCheckSummary | null;
  raydium: RaydiumMarketSnapshot | null;
  nansen: NansenBrief | null;
  flux: FluxHealth | null;
  defillama: DefiLlamaProtocolBrief | null;
  heliusNote: string;
  birdeyeNote: string;
  agreement: "aligned" | "partial" | "unavailable" | "conflict";
  summary: string;
  liveTrading: false;
};

async function probeHeliusMint(
  mint: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ status: CrossVerifyResult["providers"]["helius"]; note: string }> {
  if (!heliusConfigured(env)) {
    return { status: "NOT_CONFIGURED", note: "Helius key absent — skipped." };
  }
  try {
    const result = (await solanaJsonRpc(env, "getAccountInfo", [mint, { encoding: "base64" }], fetchImpl)) as {
      value?: unknown;
    } | null;
    const source = lastSolanaRpcSource();
    const via = source === "fallback" ? "Solana fallback" : source === "cache" ? "cached Solana read" : "Helius";
    if (!result || result.value == null) {
      return { status: "LIVE", note: `${via}: account not found (mint may be inactive).` };
    }
    return { status: "LIVE", note: `${via}: account present on Solana.` };
  } catch (err) {
    return {
      status: "UNAVAILABLE",
      note: `Helius unreachable: ${err instanceof Error ? err.message : "error"}`,
    };
  }
}

/** Solana-primary cross-check. EVM addresses only hit DexScreener + router plan. */
export async function crossVerifyTokenMarket(input: {
  address: string;
  chainId?: string;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<CrossVerifyResult> {
  const env = input.env || process.env;
  const fetchImpl = input.fetchImpl || fetch;
  const address = input.address.trim();
  const chainId = (input.chainId || "solana").toLowerCase();
  const route = selectChainProvider({
    network: chainId === "solana" ? "solana-mainnet" : chainId,
    addressHint: address,
    env,
  });

  const dex = await buildDexMarketBrief({ address, chainId, env, fetchImpl });

  let helius = {
    status: "SKIPPED" as CrossVerifyResult["providers"]["helius"],
    note: "Helius probe skipped (non-Solana).",
  };
  let birdeyeNote = "Birdeye probe skipped (non-Solana).";
  let birdeyeStatus: CrossVerifyResult["providers"]["birdeye"] = "SKIPPED";
  let birdeyePrice: number | null = null;
  let rug: RugCheckSummary | null = null;
  let raydium: RaydiumMarketSnapshot | null = null;
  let nansen: NansenBrief | null = null;
  let flux: FluxHealth | null = null;
  let defillama: DefiLlamaProtocolBrief | null = null;

  if (chainId === "solana") {
    const [h, b, r, n, f, ry, dl] = await Promise.all([
      probeHeliusMint(address, env, fetchImpl),
      fetchBirdeyePriceUsd(address, env, fetchImpl),
      fetchRugcheckSummary(address, env, fetchImpl),
      fetchNansenTokenBrief(address, env, fetchImpl),
      probeFluxHealth(env, fetchImpl),
      fetchRaydiumMarket(address, env, fetchImpl),
      fetchDefiLlamaProtocolBrief("solana", env, fetchImpl),
    ]);
    raydium = ry;
    helius = h;
    birdeyeStatus = b.freshness === "CACHED" ? "LIVE" : b.freshness;
    birdeyeNote = b.summary;
    birdeyePrice = b.priceUsd;
    rug = r;
    nansen = n;
    flux = f;
    defillama = dl;
    try {
      const flows = await fetchNansenWhoBoughtSoldBrief(address, env, fetchImpl);
      if (nansen && flows.ok) {
        nansen = {
          ...nansen,
          summary: `${nansen.summary} ${flows.summary}`,
          creditsUsed: flows.creditsUsed || nansen.creditsUsed,
        };
      } else if (nansen && !flows.ok && flows.freshness !== "NOT_CONFIGURED") {
        nansen = {
          ...nansen,
          summary: `${nansen.summary} ${flows.summary}`,
        };
      }
    } catch {
      /* fail-soft: token-information alone remains */
    }
  }

  const dexPrice = dex.pair?.priceUsd != null ? Number(dex.pair.priceUsd) : null;
  let agreement: CrossVerifyResult["agreement"] = "unavailable";
  if (dex.ok && birdeyePrice != null && dexPrice != null && dexPrice > 0 && birdeyePrice > 0) {
    const ratio = Math.abs(dexPrice - birdeyePrice) / Math.max(dexPrice, birdeyePrice);
    agreement = ratio <= 0.15 ? "aligned" : "conflict";
  } else if (dex.ok || (rug && rug.ok) || helius.status === "LIVE") {
    agreement = "partial";
  }

  const summary = [
    `Cross-verify ${address} on ${chainId} via route primary=${route.primary} market=${route.marketData} cross=${route.marketCrossCheck}.`,
    `DexScreener=${dex.ok ? dex.freshness : "UNAVAILABLE"}`,
    `Helius=${helius.status}${helius.note.startsWith("Solana fallback") ? " via Solana fallback" : helius.note.startsWith("cached Solana read") ? " via cache" : ""}`,
    `Birdeye=${birdeyeStatus}`,
    `RugCheck=${rug?.ok ? "LIVE" : chainId === "solana" ? "UNAVAILABLE" : "SKIPPED"}`,
    `Raydium=${raydium?.ok ? "LIVE" : chainId === "solana" ? "UNAVAILABLE" : "SKIPPED"}`,
    `Nansen=${nansen?.freshness || "SKIPPED"}`,
    `Flux=${flux?.freshness || "SKIPPED"}`,
    `DefiLlama=${defillama?.ok ? "LIVE" : chainId === "solana" ? "UNAVAILABLE" : "SKIPPED"}`,
    `agreement=${agreement}`,
    dex.summary,
    helius.note,
    birdeyeNote,
    rug?.summary || "",
    raydium?.summary || "",
    nansen?.summary || "",
    flux?.summary || "",
    defillama?.summary || "",
    "Advisory only — never clearance. No live trading. Missing fields stay UNAVAILABLE.",
  ]
    .filter(Boolean)
    .join(" ");

  return {
    ok: Boolean(dex.ok || helius.status === "LIVE" || birdeyeStatus === "LIVE" || rug?.ok),
    address,
    chainId,
    providers: {
      dexscreener: dex.ok ? "LIVE" : "UNAVAILABLE",
      helius: helius.status,
      birdeye: birdeyeStatus,
      rugcheck: rug?.ok ? "LIVE" : chainId === "solana" ? "UNAVAILABLE" : "SKIPPED",
      raydium: raydium?.ok ? "LIVE" : chainId === "solana" ? "UNAVAILABLE" : "SKIPPED",
      nansen: (nansen?.freshness as CrossVerifyResult["providers"]["nansen"]) || "SKIPPED",
      flux: (flux?.freshness as CrossVerifyResult["providers"]["flux"]) || "SKIPPED",
      defillama: defillama?.ok ? "LIVE" : chainId === "solana" ? "UNAVAILABLE" : "SKIPPED",
    },
    dex,
    rugcheck: rug,
    raydium,
    nansen,
    flux,
    defillama,
    heliusNote: helius.note,
    birdeyeNote,
    agreement,
    summary,
    liveTrading: false,
  };
}
