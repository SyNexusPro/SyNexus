/**
 * Cross-verify market readings across DexScreener, Helius presence, and Birdeye (when keyed).
 * Advisory only — never clears SyNScan / buyGate and never trades.
 */
import { buildDexMarketBrief, type DexMarketBrief } from "./dexscreener.js";
import { heliusConfigured, heliusHttpEndpoint } from "../helius/client.js";
import { selectChainProvider } from "../alchemy/providerRouter.js";

export type CrossVerifyResult = {
  ok: boolean;
  address: string;
  chainId: string;
  providers: {
    dexscreener: "LIVE" | "UNAVAILABLE";
    helius: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "SKIPPED";
    birdeye: "LIVE" | "UNAVAILABLE" | "NOT_CONFIGURED" | "SKIPPED";
  };
  dex: DexMarketBrief;
  heliusNote: string;
  birdeyeNote: string;
  agreement: "aligned" | "partial" | "unavailable" | "conflict";
  summary: string;
  liveTrading: false;
};

function birdeyeKey(env: Record<string, string | undefined>): string | null {
  const key = (env.BIRDEYE_API_KEY || env.VITE_BIRDEYE_API_KEY || "").trim();
  return key.length > 8 ? key : null;
}

async function probeHeliusMint(
  mint: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ status: CrossVerifyResult["providers"]["helius"]; note: string }> {
  if (!heliusConfigured(env)) {
    return { status: "NOT_CONFIGURED", note: "Helius key absent — skipped." };
  }
  try {
    const endpoint = heliusHttpEndpoint(env);
    if (!endpoint) {
      return { status: "NOT_CONFIGURED", note: "Helius endpoint unavailable." };
    }
    const response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: "dex-cross",
        method: "getAccountInfo",
        params: [mint, { encoding: "base64" }],
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      return { status: "UNAVAILABLE", note: `Helius HTTP ${response.status}.` };
    }
    const body = (await response.json()) as { result?: { value?: unknown }; error?: unknown };
    if (body.error) return { status: "UNAVAILABLE", note: "Helius RPC error." };
    if (body.result?.value == null) {
      return { status: "LIVE", note: "Helius: account not found (mint may be inactive)." };
    }
    return { status: "LIVE", note: "Helius: account present on Solana." };
  } catch (err) {
    return {
      status: "UNAVAILABLE",
      note: `Helius unreachable: ${err instanceof Error ? err.message : "error"}`,
    };
  }
}

async function probeBirdeye(
  mint: string,
  env: Record<string, string | undefined>,
  fetchImpl: typeof fetch,
): Promise<{ status: CrossVerifyResult["providers"]["birdeye"]; note: string; priceUsd: number | null }> {
  const key = birdeyeKey(env);
  if (!key) return { status: "NOT_CONFIGURED", note: "Birdeye key absent — skipped.", priceUsd: null };
  try {
    const response = await fetchImpl(
      `https://public-api.birdeye.so/defi/token_overview?address=${encodeURIComponent(mint)}`,
      {
        headers: { accept: "application/json", "X-API-KEY": key },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      return { status: "UNAVAILABLE", note: `Birdeye HTTP ${response.status}.`, priceUsd: null };
    }
    const body = (await response.json()) as { data?: { price?: number; liquidity?: number; symbol?: string } };
    const price = typeof body.data?.price === "number" ? body.data.price : null;
    return {
      status: "LIVE",
      note: `Birdeye: symbol=${body.data?.symbol || "?"} price=${price ?? "n/a"} liq=${body.data?.liquidity ?? "n/a"}`,
      priceUsd: price,
    };
  } catch (err) {
    return {
      status: "UNAVAILABLE",
      note: `Birdeye unreachable: ${err instanceof Error ? err.message : "error"}`,
      priceUsd: null,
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
  const route = selectChainProvider({ network: chainId === "solana" ? "solana-mainnet" : chainId, addressHint: address, env });

  const dex = await buildDexMarketBrief({ address, chainId, env, fetchImpl });
  let helius = {
    status: "SKIPPED" as CrossVerifyResult["providers"]["helius"],
    note: "Helius probe skipped (non-Solana).",
  };
  let birdeye = {
    status: "SKIPPED" as CrossVerifyResult["providers"]["birdeye"],
    note: "Birdeye probe skipped (non-Solana).",
    priceUsd: null as number | null,
  };

  if (chainId === "solana") {
    [helius, birdeye] = await Promise.all([
      probeHeliusMint(address, env, fetchImpl),
      probeBirdeye(address, env, fetchImpl),
    ]);
  }

  const dexPrice = dex.pair?.priceUsd != null ? Number(dex.pair.priceUsd) : null;
  let agreement: CrossVerifyResult["agreement"] = "unavailable";
  if (dex.ok && birdeye.priceUsd != null && dexPrice != null && dexPrice > 0 && birdeye.priceUsd > 0) {
    const ratio = Math.abs(dexPrice - birdeye.priceUsd) / Math.max(dexPrice, birdeye.priceUsd);
    agreement = ratio <= 0.15 ? "aligned" : "conflict";
  } else if (dex.ok && (helius.status === "LIVE" || birdeye.status === "LIVE" || birdeye.status === "NOT_CONFIGURED")) {
    agreement = "partial";
  } else if (dex.ok) {
    agreement = "partial";
  }

  const summary = [
    `Cross-verify ${address} on ${chainId} via route primary=${route.primary} market=${route.marketData} cross=${route.marketCrossCheck}.`,
    `DexScreener=${dex.ok ? "LIVE" : "UNAVAILABLE"}`,
    `Helius=${helius.status}`,
    `Birdeye=${birdeye.status}`,
    `agreement=${agreement}`,
    dex.summary,
    helius.note,
    birdeye.note,
    "Advisory only — never clearance. No live trading.",
  ].join(" ");

  return {
    ok: dex.ok || helius.status === "LIVE" || birdeye.status === "LIVE",
    address,
    chainId,
    providers: {
      dexscreener: dex.ok ? "LIVE" : "UNAVAILABLE",
      helius: helius.status,
      birdeye: birdeye.status,
    },
    dex,
    heliusNote: helius.note,
    birdeyeNote: birdeye.note,
    agreement,
    summary,
    liveTrading: false,
  };
}
