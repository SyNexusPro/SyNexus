/**
 * SyNScan / buyGate hook for the Titan AI Trading Gateway execution pipeline.
 * Screens tokens before simulate or any future live path.
 */
import { assessSwap, type BuyScreen } from "../market/buyGate.js";

export type GatewayRiskScreen = BuyScreen & {
  pipeline: "titan-trading-gateway";
  synScan: true;
};

export async function screenGatewayMint(outputMint: string): Promise<GatewayRiskScreen> {
  const screen = await assessSwap(outputMint);
  return {
    ...screen,
    pipeline: "titan-trading-gateway",
    synScan: true,
  };
}

export function screenFailsClosed(screen: GatewayRiskScreen): boolean {
  return !screen.allowed;
}
