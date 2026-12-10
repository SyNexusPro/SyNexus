/**
 * SyNScan / buyGate hook for the Titan AI Trading Gateway execution pipeline.
 * Screens tokens before simulate or any future live path.
 * Solana: GoPlus via buyGate + DexScreener market cross-check (never clearance).
 * EVM: GoPlus token_security (Alchemy metadata never clears).
 */
import { assessSwap, type BuyScreen } from "../market/buyGate.js";
import { assessEvmToken } from "../market/evmBuyGate.js";
import { alchemyEvmTokenAssist } from "../alchemy/intelligence.js";
import { isEvmAddress } from "../alchemy/client.js";
import type { AlchemyNetworkId } from "../alchemy/networks.js";
import { buildDexMarketBrief } from "../market/dexscreener.js";
import { fetchRugcheckSummary } from "../market/rugcheck.js";
import { fetchRaydiumMarket } from "../market/raydiumMarket.js";

export type GatewayRiskScreen = BuyScreen & {
  pipeline: "titan-trading-gateway";
  synScan: true;
  alchemyAssist?: string | null;
  dexMarketAssist?: string | null;
  securityProvider?: "goplus" | "goplus-evm" | null;
};

export async function screenGatewayMint(
  outputMint: string,
  network: AlchemyNetworkId = "eth-mainnet",
): Promise<GatewayRiskScreen> {
  if (isEvmAddress(outputMint)) {
    const [screen, assist, dex] = await Promise.all([
      assessEvmToken(outputMint, network),
      alchemyEvmTokenAssist({ contractAddress: outputMint, network }),
      buildDexMarketBrief({
        address: outputMint,
        chainId: network.includes("base")
          ? "base"
          : network.includes("polygon")
            ? "polygon"
            : network.includes("arbitrum")
              ? "arbitrum"
              : network.includes("bsc") || network.includes("bnb")
                ? "bsc"
                : network.includes("avalanche")
                  ? "avalanche"
                  : "ethereum",
      }),
    ]);
    return {
      kind: screen.kind,
      allowed: screen.allowed,
      guarantee: false,
      checkedAt: screen.checkedAt,
      listed: screen.listed,
      priceUsd: screen.priceUsd ?? (dex.pair?.priceUsd != null ? Number(dex.pair.priceUsd) : null),
      reasons: screen.reasons.length ? screen.reasons : screen.allowed ? [] : ["evm_not_cleared"],
      note: `SyNScan EVM GoPlus screen. ${screen.note} Alchemy metadata assist (never a clearance): ${assist.note} DexScreener cross-check (never a clearance): ${dex.summary} No live trading.`,
      pipeline: "titan-trading-gateway",
      synScan: true,
      alchemyAssist: assist.note,
      dexMarketAssist: dex.summary,
      securityProvider: "goplus-evm",
    };
  }
  const [screen, dex, rug, raydium] = await Promise.all([
    assessSwap(outputMint),
    buildDexMarketBrief({ address: outputMint, chainId: "solana" }),
    fetchRugcheckSummary(outputMint),
    fetchRaydiumMarket(outputMint),
  ]);
  return {
    ...screen,
    priceUsd: screen.priceUsd ?? (dex.pair?.priceUsd != null ? Number(dex.pair.priceUsd) : raydium.priceUsd),
    note: `${screen.note} DexScreener cross-check (never a clearance): ${dex.summary} Raydium market (never a clearance): ${raydium.summary} RugCheck assist (never a clearance): ${rug.summary}`,
    pipeline: "titan-trading-gateway",
    synScan: true,
    alchemyAssist: null,
    dexMarketAssist: `${dex.summary} | ${raydium.summary} | ${rug.summary}`,
    securityProvider: "goplus",
  };
}

export function screenFailsClosed(screen: GatewayRiskScreen): boolean {
  return !screen.allowed;
}
