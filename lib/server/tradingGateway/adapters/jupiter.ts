/**
 * Jupiter adapter — wraps the existing lite quote path used by /api/trade/quote.
 * Live swaps still require wallet signature + separate live gates.
 */
import { simulateFill } from "../simulate.js";
import type { RouteOption, VenueAdapter, VenueHealth } from "../types.js";

const LITE_QUOTE = "https://lite-api.jup.ag/swap/v1/quote";

async function probeHealth(): Promise<VenueHealth> {
  const started = Date.now();
  try {
    const params = new URLSearchParams({
      inputMint: "So11111111111111111111111111111111111111112",
      outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      amount: "1000000",
      slippageBps: "50",
    });
    const res = await fetch(`${LITE_QUOTE}?${params.toString()}`, {
      signal: AbortSignal.timeout(8_000),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return {
        adapterId: "jupiter",
        status: "degraded",
        checkedAt: new Date().toISOString(),
        latencyMs,
        detail: `Jupiter quote probe returned HTTP ${res.status}.`,
        deprecatedEndpoints: [],
      };
    }
    return {
      adapterId: "jupiter",
      status: "ok",
      checkedAt: new Date().toISOString(),
      latencyMs,
      detail: "Jupiter lite quote API reachable.",
      deprecatedEndpoints: [],
    };
  } catch (err) {
    return {
      adapterId: "jupiter",
      status: "down",
      checkedAt: new Date().toISOString(),
      latencyMs: Date.now() - started,
      detail: err instanceof Error ? err.message : "Jupiter probe failed.",
      deprecatedEndpoints: [],
    };
  }
}

export const jupiterAdapter: VenueAdapter = {
  meta: {
    id: "jupiter",
    name: "Jupiter",
    kind: "dex_aggregator",
    networks: ["solana"],
    capabilities: ["prices", "quote", "simulate"],
    authModel: "wallet_sign",
    docsUrl: "https://dev.jup.ag/docs/api",
    officialApiBase: "https://lite-api.jup.ag",
    authLimitation: null,
    feeDisclosure: "Network fees plus optional SyNexus platform fee bps on membership quotes. Jupiter route fees vary by path.",
    supportsLimitedWalletPermissions: true,
  },
  health: async () => probeHealth(),
  discoverRoutes: async (input) => {
    try {
      const params = new URLSearchParams({
        inputMint: input.inputMint,
        outputMint: input.outputMint,
        amount: input.amount,
        slippageBps: "50",
        restrictIntermediateTokens: "true",
      });
      const res = await fetch(`${LITE_QUOTE}?${params.toString()}`, {
        signal: AbortSignal.timeout(8_000),
      });
      const quote = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      if (!res.ok || !quote?.outAmount) {
        return [
          {
            adapterId: "jupiter",
            network: "solana",
            pairLabel: `${input.inputMint.slice(0, 4)}→${input.outputMint.slice(0, 4)}`,
            inAmount: input.amount,
            outAmount: null,
            feeBpsEstimate: null,
            liquidityHint: null,
            executable: false,
            note: "Jupiter did not return a quote for this pair.",
          } satisfies RouteOption,
        ];
      }
      return [
        {
          adapterId: "jupiter",
          network: "solana",
          pairLabel: `${String(quote.inputMint || input.inputMint).slice(0, 6)}→${String(quote.outputMint || input.outputMint).slice(0, 6)}`,
          inAmount: String(quote.inAmount || input.amount),
          outAmount: String(quote.outAmount),
          feeBpsEstimate: typeof quote.platformFee === "object" ? null : 0,
          liquidityHint: Array.isArray(quote.routePlan) ? `${quote.routePlan.length} hop(s)` : "route available",
          executable: false,
          note: "Quote only. Simulate-first; live needs wallet sign + owner-armed live gates.",
        },
      ];
    } catch (err) {
      return [
        {
          adapterId: "jupiter",
          network: "solana",
          pairLabel: "jupiter",
          inAmount: input.amount,
          outAmount: null,
          feeBpsEstimate: null,
          liquidityHint: null,
          executable: false,
          note: err instanceof Error ? err.message : "Jupiter route discovery failed.",
        },
      ];
    }
  },
  simulate: async (req) =>
    simulateFill(req, jupiterAdapter.meta.feeDisclosure),
};
