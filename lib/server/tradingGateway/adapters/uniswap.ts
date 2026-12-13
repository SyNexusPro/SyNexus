/**
 * Uniswap adapter — EVM discovery placeholder with official docs metadata.
 * No custody; no private keys; simulate-only until owner-armed live path exists.
 */
import { simulateFill } from "../simulate.js";
import type { VenueAdapter } from "../types.js";

export const uniswapAdapter: VenueAdapter = {
  meta: {
    id: "uniswap",
    name: "Uniswap",
    kind: "amm",
    networks: ["ethereum", "base", "arbitrum", "polygon"],
    capabilities: ["prices", "simulate"],
    authModel: "wallet_sign",
    docsUrl: "https://docs.uniswap.org/",
    officialApiBase: "https://api.uniswap.org",
    authLimitation: null,
    feeDisclosure: "Uniswap pool fees plus L1/L2 gas. Blockchain fees are paid by the member wallet.",
    supportsLimitedWalletPermissions: true,
  },
  health: async () => ({
    adapterId: "uniswap",
    status: "unarmed",
    checkedAt: new Date().toISOString(),
    latencyMs: null,
    detail: "Uniswap adapter registered for discovery/simulation. Live routing not armed.",
    deprecatedEndpoints: [],
  }),
  discoverRoutes: async (input) => [
    {
      adapterId: "uniswap",
      network: "ethereum",
      pairLabel: "uniswap-v3",
      inAmount: input.amount,
      outAmount: null,
      feeBpsEstimate: null,
      liquidityHint: null,
      executable: false,
      note: "Uniswap venues are catalogued. Live EVM execution requires owner-approved integration deploy.",
    },
  ],
  simulate: async (req) => simulateFill(req, uniswapAdapter.meta.feeDisclosure),
};
