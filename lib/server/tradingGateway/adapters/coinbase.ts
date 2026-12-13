/**
 * Coinbase adapter — official OAuth preferred for CEX connectivity.
 * Prices reuse public endpoints; trading requires OAuth + owner arm + live gates.
 */
import { simulateFill } from "../simulate.js";
import type { VenueAdapter } from "../types.js";

export const coinbaseAdapter: VenueAdapter = {
  meta: {
    id: "coinbase",
    name: "Coinbase",
    kind: "cex",
    networks: ["cex"],
    capabilities: ["prices", "simulate"],
    authModel: "platform_oauth",
    docsUrl: "https://docs.cdp.coinbase.com/",
    officialApiBase: "https://api.coinbase.com",
    authLimitation: null,
    feeDisclosure: "Coinbase trading fees apply per their schedule. SyNexus Pantheon does not add a separate bot fee; network/CEX charges still apply.",
    supportsLimitedWalletPermissions: false,
  },
  health: async (env) => {
    const started = Date.now();
    const oauthReady = Boolean(String(env.COINBASE_CLIENT_ID || "").trim() && String(env.COINBASE_CLIENT_SECRET || "").trim());
    try {
      const res = await fetch("https://api.exchange.coinbase.com/products/SOL-USD/stats", {
        signal: AbortSignal.timeout(6_000),
      });
      return {
        adapterId: "coinbase",
        status: res.ok ? (oauthReady ? "ok" : "degraded") : "degraded",
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - started,
        detail: res.ok
          ? oauthReady
            ? "Coinbase public prices OK; OAuth client configured (live still owner-armed)."
            : "Coinbase public prices OK. Configure COINBASE_CLIENT_ID/SECRET for official OAuth — never expose secrets to the frontend."
          : `Coinbase stats HTTP ${res.status}.`,
        deprecatedEndpoints: [],
      };
    } catch (err) {
      return {
        adapterId: "coinbase",
        status: "down",
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - started,
        detail: err instanceof Error ? err.message : "Coinbase probe failed.",
        deprecatedEndpoints: [],
      };
    }
  },
  discoverRoutes: async (input) => [
    {
      adapterId: "coinbase",
      network: "cex",
      pairLabel: "SOL-USD",
      inAmount: input.amount,
      outAmount: null,
      feeBpsEstimate: null,
      liquidityHint: "CEX book — OAuth delegated auth required for member trading",
      executable: false,
      note: "Coinbase uses official OAuth when enabled. SyNexus never stores member exchange passwords.",
    },
  ],
  simulate: async (req) => simulateFill(req, coinbaseAdapter.meta.feeDisclosure),
};
