/**
 * Kraken adapter — discloses API-key limitation when OAuth is unavailable.
 * No credential bypass; member API keys are not collected by this adapter.
 */
import { simulateFill } from "../simulate.js";
import type { VenueAdapter } from "../types.js";

export const krakenAdapter: VenueAdapter = {
  meta: {
    id: "kraken",
    name: "Kraken",
    kind: "cex",
    networks: ["cex"],
    capabilities: ["prices", "simulate"],
    authModel: "member_api_key_required",
    docsUrl: "https://docs.kraken.com/api/",
    officialApiBase: "https://api.kraken.com",
    authLimitation:
      "Kraken does not offer a SyNexus-compatible delegated OAuth trading flow today. Individual API credentials would be required for live orders — SyNexus will not bypass that requirement or collect secrets in the frontend. Prices and simulation remain available.",
    feeDisclosure: "Kraken maker/taker fees apply per their schedule. Blockchain fees may also apply for deposits/withdrawals.",
    supportsLimitedWalletPermissions: false,
  },
  health: async () => {
    const started = Date.now();
    try {
      const res = await fetch("https://api.kraken.com/0/public/Ticker?pair=SOLUSD", {
        signal: AbortSignal.timeout(6_000),
      });
      return {
        adapterId: "kraken",
        status: res.ok ? "ok" : "degraded",
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - started,
        detail: res.ok
          ? "Kraken public ticker OK. Live trading blocked without official delegated auth alternative."
          : `Kraken ticker HTTP ${res.status}.`,
        deprecatedEndpoints: [],
      };
    } catch (err) {
      return {
        adapterId: "kraken",
        status: "down",
        checkedAt: new Date().toISOString(),
        latencyMs: Date.now() - started,
        detail: err instanceof Error ? err.message : "Kraken probe failed.",
        deprecatedEndpoints: [],
      };
    }
  },
  discoverRoutes: async (input) => [
    {
      adapterId: "kraken",
      network: "cex",
      pairLabel: "SOLUSD",
      inAmount: input.amount,
      outAmount: null,
      feeBpsEstimate: null,
      liquidityHint: null,
      executable: false,
      note: krakenAdapter.meta.authLimitation || "Kraken live trading unavailable without member API keys.",
    },
  ],
  simulate: async (req) => simulateFill(req, krakenAdapter.meta.feeDisclosure),
};
