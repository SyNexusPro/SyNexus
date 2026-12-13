/** Always-on paper venue used when comparing routes safely. */
import { simulateFill } from "../simulate.js";
import type { VenueAdapter } from "../types.js";

export const simulateVenueAdapter: VenueAdapter = {
  meta: {
    id: "simulate",
    name: "Titan Simulate",
    kind: "read_only",
    networks: ["solana", "ethereum", "cex"],
    capabilities: ["simulate"],
    authModel: "none_public",
    docsUrl: "https://synexus.app",
    officialApiBase: "internal://titan-simulate",
    authLimitation: null,
    feeDisclosure: "No venue fees in simulation. Real blockchain and exchange fees apply only on live trades.",
    supportsLimitedWalletPermissions: true,
  },
  health: async () => ({
    adapterId: "simulate",
    status: "ok",
    checkedAt: new Date().toISOString(),
    latencyMs: 0,
    detail: "Local simulate venue always available.",
    deprecatedEndpoints: [],
  }),
  discoverRoutes: async (input) => [
    {
      adapterId: "simulate",
      network: "solana",
      pairLabel: "paper",
      inAmount: input.amount,
      outAmount: null,
      feeBpsEstimate: 0,
      liquidityHint: "unlimited paper liquidity",
      executable: false,
      note: "Default safe venue for Alexis and Hera route practice.",
    },
  ],
  simulate: async (req) => simulateFill(req, simulateVenueAdapter.meta.feeDisclosure),
};
