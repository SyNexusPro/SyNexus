/**
 * Raydium adapter — discovery via DexScreener labels (no SDK rewrite).
 * Execution routes remain quote/simulate until a dedicated Raydium path is owner-armed.
 */
import { simulateFill } from "../simulate.js";
import type { VenueAdapter } from "../types.js";
import { raydiumApiBase } from "../../market/raydiumMarket.js";

export const raydiumAdapter: VenueAdapter = {
  meta: {
    id: "raydium",
    name: "Raydium",
    kind: "amm",
    networks: ["solana"],
    capabilities: ["prices", "simulate"],
    authModel: "wallet_sign",
    docsUrl: "https://docs.raydium.io/raydium/",
    officialApiBase: "https://api-v3.raydium.io",
    authLimitation: null,
    feeDisclosure: "Raydium pool fees plus Solana network fees. Third-party charges vary by pool.",
    supportsLimitedWalletPermissions: true,
  },
  health: async () => {
    const started = Date.now();
    try {
      const res = await fetch(`${raydiumApiBase()}/main/version`, {
        signal: AbortSignal.timeout(6_000),
      });
      return {
        adapterId: "raydium",
        status: res.ok ? "ok" : "degraded",
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - started,
        detail: res.ok ? "Raydium public API reachable." : `Raydium version probe HTTP ${res.status}.`,
        deprecatedEndpoints: [],
      };
    } catch (err) {
      return {
        adapterId: "raydium",
        status: "down",
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - started,
        detail: err instanceof Error ? err.message : "Raydium probe failed.",
        deprecatedEndpoints: [],
      };
    }
  },
  discoverRoutes: async (input) => [
    {
      adapterId: "raydium",
      network: "solana",
      pairLabel: "raydium-amm",
      inAmount: input.amount,
      outAmount: null,
      feeBpsEstimate: null,
      liquidityHint: "Discover via Jupiter aggregator when available; direct AMM live path unarmed.",
      executable: false,
      note: "Raydium is registered for discovery and simulation. Prefer Jupiter for Solana execution quotes today.",
    },
  ],
  simulate: async (req) => simulateFill(req, raydiumAdapter.meta.feeDisclosure),
};
